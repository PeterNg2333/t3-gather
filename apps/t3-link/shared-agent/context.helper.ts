import { lstat, open, realpath } from 'node:fs/promises'
import { isAbsolute, join, relative, sep } from 'node:path'
import { isRecord } from '../json.helper.ts'
import type { SharedContext, SharedScope } from './types.ts'

const MAX_FILE_BYTES = 8192
const MAX_CONTEXT_BYTES = 16384
const MAX_LISTED_FILES = 20
const FORBIDDEN_PATH =
  /(^|\/)(\.env[^/]*|\.git|\.ssh|id_rsa[^/]*|id_ed25519[^/]*)(\/|$)|\.(key|pem)$/i
const SCOPE_KEYS: readonly string[] = [
  'version',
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

const parseScope = (raw: unknown): SharedScope => {
  if (
    !isRecord(raw) ||
    Object.keys(raw).some((key) => !SCOPE_KEYS.includes(key)) ||
    raw.version !== 1 ||
    raw.readOnly !== true ||
    raw.allowShell !== false
  ) {
    throw new Error('scope.json must use version 1, readOnly: true and allowShell: false.')
  }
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
    readOnly: true,
    allowShell: false,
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

export { loadContext }
