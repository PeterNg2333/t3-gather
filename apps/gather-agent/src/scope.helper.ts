import { access, lstat, mkdir, open, readdir, realpath, writeFile } from 'node:fs/promises'
import { isAbsolute, join, relative, sep } from 'node:path'
import { isRecord } from './json.helper.ts'
import type { AgentMode, ScopeConfig, SharedContext } from './types.ts'

const MAX_FILE_BYTES = 8192
const MAX_CONTEXT_BYTES = 16384
const MAX_LISTED_FILES = 20
const FORBIDDEN_PATH =
  /(^|\/)(\.env[^/]*|\.git|\.ssh|id_rsa[^/]*|id_ed25519[^/]*)(\/|$)|\.(key|pem)$/i
const ALLOWED_SCOPE_KEYS: readonly string[] = [
  'version',
  'mode',
  'readOnly',
  'allowShell',
  'skills',
  'files',
  'maxInputChars',
  'maxHistoryChars',
  'maxOutputTokens',
  'maxTurns',
]

const validateRelativePath = (name: unknown): string => {
  if (
    typeof name !== 'string' ||
    !name ||
    isAbsolute(name) ||
    /[:\\]/.test(name) ||
    name.split('/').some((part) => !part || part === '.' || part === '..') ||
    FORBIDDEN_PATH.test(name)
  ) {
    throw new Error(`Invalid shared file path: ${String(name)}`)
  }
  return name
}

const readInside = async (root: string, rawName: unknown): Promise<string> => {
  const name = validateRelativePath(rawName)
  let current = root
  for (const part of name.split('/')) {
    current = join(current, part)
    if ((await lstat(current)).isSymbolicLink()) {
      throw new Error(`Shared files must use direct paths: ${name}`)
    }
  }
  const resolved = await realpath(current)
  const within = relative(root, resolved)
  if (within === '..' || within.startsWith(`..${sep}`) || isAbsolute(within)) {
    throw new Error('File is outside the shared folder.')
  }
  const handle = await open(resolved, 'r')
  try {
    if (!(await handle.stat()).isFile()) throw new Error(`Shared path must be a file: ${name}`)
    const buffer = Buffer.alloc(MAX_FILE_BYTES + 1)
    let size = 0
    while (size < buffer.length) {
      const { bytesRead } = await handle.read(buffer, size, buffer.length - size)
      if (!bytesRead) break
      size += bytesRead
    }
    if (size > MAX_FILE_BYTES) throw new Error(`Shared file exceeds 8 KiB: ${name}`)
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, size))
  } finally {
    await handle.close()
  }
}

const readLimit = (scope: Record<string, unknown>, name: string, maximum: number): number => {
  const value = scope[name]
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > maximum) {
    throw new Error(`Invalid scope limit: ${name}`)
  }
  return value
}

const parseStringList = (value: unknown): string[] => {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
    throw new Error('Scope file lists must contain string paths.')
  }
  return value.map(String)
}

const resolveScopeMode = (raw: Record<string, unknown>): AgentMode => {
  if (raw.mode === 'supervised') {
    if (raw.readOnly === true || raw.allowShell === false) {
      throw new Error('scope.json supervised mode conflicts with readOnly/allowShell flags.')
    }
    return 'supervised'
  }
  if (raw.mode === 'read-only') {
    if (raw.readOnly === false || raw.allowShell === true) {
      throw new Error('scope.json read-only mode conflicts with readOnly/allowShell flags.')
    }
    return 'read-only'
  }
  if (raw.mode !== undefined) {
    throw new Error('scope.json mode must be "read-only" or "supervised".')
  }
  if (raw.readOnly === true && raw.allowShell === false) {
    return 'read-only'
  }
  throw new Error(
    'scope.json must declare mode ("read-only" or "supervised"), or legacy readOnly: true with allowShell: false.',
  )
}

const parseScope = (raw: unknown): ScopeConfig => {
  if (
    !isRecord(raw) ||
    Object.keys(raw).some((key) => !ALLOWED_SCOPE_KEYS.includes(key)) ||
    raw.version !== 1
  ) {
    throw new Error('scope.json must use version 1 with valid scope keys.')
  }
  const mode = resolveScopeMode(raw)
  const skills = parseStringList(raw.skills)
  const files = parseStringList(raw.files)
  if (
    skills.length + files.length > MAX_LISTED_FILES ||
    !skills.every((name) => name.startsWith('skills/') && name.endsWith('.md'))
  ) {
    throw new Error('List up to 20 files, with skills stored as skills/*.md.')
  }
  return {
    version: 1,
    mode,
    skills,
    files,
    maxInputChars: readLimit(raw, 'maxInputChars', 4000),
    maxHistoryChars: readLimit(raw, 'maxHistoryChars', 8000),
    maxOutputTokens: readLimit(raw, 'maxOutputTokens', 1024),
    maxTurns: readLimit(raw, 'maxTurns', 100),
  }
}

const loadContext = async (folder: string): Promise<SharedContext> => {
  const root = await realpath(folder)
  const parsed: unknown = JSON.parse(await readInside(root, 'scope.json'))
  const scope = parseScope(parsed)
  const names = ['prompt.md', ...scope.skills, ...scope.files]
  if (new Set(names).size !== names.length || names.includes('scope.json')) {
    throw new Error('Shared file paths must be unique.')
  }
  const contents = await Promise.all(names.map((name) => readInside(root, name)))
  const prompt = contents[0] ?? ''
  if (!prompt.trim()) throw new Error('prompt.md must contain instructions.')
  const systemPrompt = contents
    .map((content, index) => (index ? `# ${names[index]}\n${content}` : content))
    .join('\n\n')
  if (Buffer.byteLength(systemPrompt, 'utf8') > MAX_CONTEXT_BYTES) {
    throw new Error('Shared context exceeds 16 KiB.')
  }
  return { root, scope, systemPrompt }
}

const fileExists = async (filePath: string): Promise<boolean> => {
  try {
    await access(filePath)
    return true
  } catch {
    return false
  }
}

const DISCOVERABLE_EXT = /\.(?:md|txt|json|yaml|yml|csv)$/i

const discoverSafeFiles = async (root: string): Promise<{ skills: string[]; files: string[] }> => {
  const skills: string[] = []
  const files: string[] = []
  let totalBytes = 0
  const walk = async (relDir: string, depth: number): Promise<void> => {
    if (depth > 3 || skills.length + files.length >= MAX_LISTED_FILES) return
    const absDir = relDir ? join(root, relDir) : root
    const entries = await readdir(absDir, { withFileTypes: true }).catch(() => [])
    entries.sort((a, b) => a.name.localeCompare(b.name))
    for (const entry of entries) {
      if (skills.length + files.length >= MAX_LISTED_FILES) return
      const rel = relDir ? `${relDir}/${entry.name}` : entry.name
      if (rel === 'prompt.md' || rel === 'scope.json' || FORBIDDEN_PATH.test(rel)) continue
      if (entry.name.startsWith('.') || entry.name === 'node_modules') continue
      const abs = join(root, rel)
      const info = await lstat(abs).catch(() => null)
      if (!info || info.isSymbolicLink()) continue
      if (info.isDirectory()) {
        await walk(rel, depth + 1)
        continue
      }
      if (!info.isFile() || !DISCOVERABLE_EXT.test(entry.name)) continue
      if (info.size === 0 || info.size > MAX_FILE_BYTES) continue
      if (totalBytes + info.size > MAX_CONTEXT_BYTES - 2048) continue
      totalBytes += info.size
      if (rel.startsWith('skills/') && rel.endsWith('.md')) skills.push(rel)
      else files.push(rel)
    }
  }
  await walk('', 0)
  return { skills, files }
}

const scaffoldFolder = async (folder: string, mode: AgentMode): Promise<readonly string[]> => {
  await mkdir(folder, { recursive: true })
  const created: string[] = []
  const promptPath = join(folder, 'prompt.md')
  const scopePath = join(folder, 'scope.json')
  if (!(await fileExists(promptPath))) {
    const promptBody = [
      '# Shared Folder Agent',
      '',
      'Answer teammate questions using only the files inside this shared folder.',
      'Never attempt to read or modify files outside this folder.',
      'If information is missing from this folder, state that clearly.',
      '',
    ].join('\n')
    await writeFile(promptPath, promptBody)
    created.push('prompt.md')
  }
  if (!(await fileExists(scopePath))) {
    const discovered = await discoverSafeFiles(folder)
    const starterScope = {
      version: 1,
      mode,
      skills: discovered.skills,
      files: discovered.files,
      maxInputChars: 1800,
      maxHistoryChars: 6000,
      maxOutputTokens: 512,
      maxTurns: 30,
    }
    await writeFile(scopePath, `${JSON.stringify(starterScope, null, 2)}\n`)
    created.push('scope.json')
  }
  return created
}

const setScopeMode = async (folder: string, mode: AgentMode): Promise<void> => {
  const root = await realpath(folder)
  const raw: unknown = JSON.parse(await readInside(root, 'scope.json'))
  const parsed = parseScope(raw)
  if (parsed.mode === mode) return
  const updated = {
    version: 1,
    mode,
    skills: parsed.skills,
    files: parsed.files,
    maxInputChars: parsed.maxInputChars,
    maxHistoryChars: parsed.maxHistoryChars,
    maxOutputTokens: parsed.maxOutputTokens,
    maxTurns: parsed.maxTurns,
  }
  await writeFile(join(root, 'scope.json'), `${JSON.stringify(updated, null, 2)}\n`)
}

export {
  discoverSafeFiles,
  loadContext,
  parseScope,
  scaffoldFolder,
  setScopeMode,
  validateRelativePath,
}
