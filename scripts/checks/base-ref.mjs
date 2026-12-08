import { execFileSync } from 'node:child_process'

const cleanGitEnv = () => {
  const env = { ...process.env }
  for (const key of Object.keys(env)) {
    if (key.startsWith('GIT_')) {
      delete env[key]
    }
  }
  return env
}

const gitOutput = (repoRoot, args) => {
  try {
    return execFileSync('git', args, {
      cwd: repoRoot,
      env: cleanGitEnv(),
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim()
  } catch {
    return null
  }
}

const resolveDefaultBaseRef = (repoRoot, candidates = ['origin/dev', 'origin/main', 'dev', 'main']) => {
  const available = candidates.filter((ref) => gitOutput(repoRoot, ['rev-parse', '--verify', '--quiet', ref]) !== null)
  if (available.length === 0) {
    return 'origin/main'
  }
  const remoteCandidates = available.filter((ref) => ref.startsWith('origin/'))
  const pool = remoteCandidates.length > 0 ? remoteCandidates : available
  let bestRef = pool[0]
  let bestCount = Number.POSITIVE_INFINITY
  for (const ref of pool) {
    const raw = gitOutput(repoRoot, ['rev-list', '--count', `${ref}..HEAD`])
    const count = raw === null ? Number.POSITIVE_INFINITY : Number.parseInt(raw, 10)
    if (count < bestCount) {
      bestCount = count
      bestRef = ref
    }
  }
  return bestRef
}

export { cleanGitEnv, resolveDefaultBaseRef }
