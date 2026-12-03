import { lstat, open, realpath } from 'node:fs/promises'
import { isAbsolute, join, relative, sep } from 'node:path'

const MAX_FILE_BYTES = 8192
const MAX_CONTEXT_BYTES = 16384
const forbidden = /(^|\/)(\.env[^/]*|\.git|\.ssh|id_rsa[^/]*|id_ed25519[^/]*)(\/|$)|\.(key|pem)$/i

async function readInside(root, name) {
  if (typeof name !== 'string' || !name || isAbsolute(name) || /[:\\]/.test(name) ||
      name.split('/').some(part => !part || part === '.' || part === '..') || forbidden.test(name)) {
    throw new Error('Invalid shared file path: ' + String(name))
  }
  let path = root
  for (const part of name.split('/')) {
    path = join(path, part)
    if ((await lstat(path)).isSymbolicLink()) throw new Error('Shared files must use direct paths: ' + name)
  }
  const resolved = await realpath(path)
  const within = relative(root, resolved)
  if (within === '..' || within.startsWith('..' + sep) || isAbsolute(within)) throw new Error('File is outside the shared folder.')
  const handle = await open(resolved, 'r')
  try {
    if (!(await handle.stat()).isFile()) throw new Error('Shared path must be a file: ' + name)
    const buffer = Buffer.alloc(MAX_FILE_BYTES + 1)
    let size = 0
    while (size < buffer.length) {
      const { bytesRead } = await handle.read(buffer, size, buffer.length - size)
      if (!bytesRead) break
      size += bytesRead
    }
    if (size > MAX_FILE_BYTES) throw new Error('Shared file exceeds 8 KiB: ' + name)
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, size))
  } finally {
    await handle.close()
  }
}

function integer(scope, name, maximum) {
  if (!Number.isInteger(scope[name]) || scope[name] < 1 || scope[name] > maximum) {
    throw new Error('Invalid scope limit: ' + name)
  }
}

export async function loadContext(folder) {
  const root = await realpath(folder)
  const scope = JSON.parse(await readInside(root, 'scope.json'))
  const keys = ['version', 'readOnly', 'allowShell', 'skills', 'files', 'maxInputChars', 'maxHistoryChars', 'maxOutputTokens', 'maxTurns']
  if (!scope || typeof scope !== 'object' || Object.keys(scope).some(key => !keys.includes(key)) ||
      scope.version !== 1 || scope.readOnly !== true || scope.allowShell !== false) {
    throw new Error('scope.json must use version 1, readOnly: true and allowShell: false.')
  }
  integer(scope, 'maxInputChars', 4000)
  integer(scope, 'maxHistoryChars', 8000)
  integer(scope, 'maxOutputTokens', 1024)
  integer(scope, 'maxTurns', 100)
  if (!Array.isArray(scope.skills) || !Array.isArray(scope.files) || scope.skills.length + scope.files.length > 20 ||
      !scope.skills.every(name => typeof name === 'string' && name.startsWith('skills/') && name.endsWith('.md'))) {
    throw new Error('List up to 20 files, with skills stored as skills/*.md.')
  }
  const names = ['prompt.md', ...scope.skills, ...scope.files]
  if (new Set(names).size !== names.length || names.includes('scope.json')) throw new Error('Shared file paths must be unique.')
  const text = await Promise.all(names.map(name => readInside(root, name)))
  if (!text[0].trim()) throw new Error('prompt.md must contain instructions.')
  const systemPrompt = text.map((content, index) => index ? '# ' + names[index] + '\n' + content : content).join('\n\n')
  if (Buffer.byteLength(systemPrompt, 'utf8') > MAX_CONTEXT_BYTES) throw new Error('Shared context exceeds 16 KiB.')
  return { root, scope, systemPrompt }
}
