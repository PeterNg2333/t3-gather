import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

if (existsSync(path.join(repoRoot, '.git')) && existsSync(path.join(repoRoot, '.githooks'))) {
  try {
    execFileSync('git', ['config', 'core.hooksPath', '.githooks'], {
      cwd: repoRoot,
      stdio: 'ignore',
    })
  } catch {
    process.exit(0)
  }
}
