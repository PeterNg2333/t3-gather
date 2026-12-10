import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { cleanGitEnv } from './base-ref.mjs'
import { FAST_SUITES, GLOBAL_INPUTS } from './test-inputs.ts'
import type { Suite } from './test-inputs.ts'

type InputEntry = readonly [file: string, oid: string]
type Toolchain = Readonly<Record<string, string>>
type LocalEntry = { fingerprint: string; head: string; createdAt: string }
type LocalStore = Record<string, LocalEntry>
type UndeclaredReference = { suite: string; file: string; spec: string; target: string }

const SCHEMA = 1
const LOCAL_EVIDENCE_REL = '.state/test-evidence.local.json'
const SOURCE_FILE_REGEX = /\.[cm]?[jt]sx?$/
const STATIC_IMPORT_REGEX =
  /^\s*(?:(?:import|export)\b[^'"\n]*?\bfrom\s*|\}\s*from\s*|import\s*)['"]([^'"]+)['"]/gm
const DYNAMIC_REFERENCE_REGEX =
  /\b(?:import|require)\s*\(\s*['"]([^'"]+)['"]|\bnew URL\(\s*['"]([^'"]+)['"]\s*,\s*import\.meta\.url/g

const git = (repoRoot: string, args: readonly string[], input?: string): string =>
  execFileSync('git', args, {
    cwd: repoRoot,
    env: cleanGitEnv(),
    encoding: 'utf8',
    input,
    maxBuffer: 256 * 1024 * 1024,
    stdio: ['pipe', 'pipe', 'pipe'],
  })

const sha256 = (data: string | Buffer): string => createHash('sha256').update(data).digest('hex')

const formatJst = (iso: string): string =>
  `${new Date(iso).toLocaleString('sv-SE', { timeZone: 'Asia/Tokyo' }).slice(0, 16)} JST`

const byPath = (a: InputEntry, b: InputEntry): number => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)

const splitNul = (text: string): string[] => text.split('\0').filter(Boolean)

const suitePathspecs = (suite: Suite): string[] =>
  [...new Set([...GLOBAL_INPUTS, ...suite.inputs])].sort()

const listTreeInputs = (repoRoot: string, rev: string, specs: readonly string[]): InputEntry[] => {
  const args = ['ls-tree', '-r', '-z', '--full-tree', rev]
  const out = git(repoRoot, specs.includes('.') ? args : [...args, '--', ...specs])
  return splitNul(out)
    .map((line): InputEntry => {
      const tab = line.indexOf('\t')
      return [line.slice(tab + 1), line.slice(0, tab).split(' ')[2] ?? '']
    })
    .sort(byPath)
}

const listWorkingInputs = (repoRoot: string, specs: readonly string[]): InputEntry[] => {
  const listed = git(repoRoot, [
    'ls-files',
    '-z',
    '--cached',
    '--others',
    '--exclude-standard',
    '--',
    ...specs,
  ])
  const files = [...new Set(splitNul(listed))]
    .filter((file) => existsSync(path.join(repoRoot, file)))
    .sort()
  if (files.length === 0) {
    return []
  }
  const oids = git(repoRoot, ['hash-object', '--stdin-paths'], `${files.join('\n')}\n`)
    .trim()
    .split(/\r?\n/)
  return files.map((file, index): InputEntry => [file, oids[index] ?? ''])
}

const fingerprint = (suite: Suite, inputs: readonly InputEntry[], toolchain: Toolchain): string =>
  sha256(
    JSON.stringify({
      schema: SCHEMA,
      suite: suite.name,
      commands: suite.commands,
      shards: suite.shards,
      toolchain: Object.fromEntries(Object.entries(toolchain).sort(([a], [b]) => (a < b ? -1 : 1))),
      inputs,
    }),
  )

const ciToolchain = (env: NodeJS.ProcessEnv = process.env): Toolchain => ({
  runner: `${env.ImageOS ?? 'unknown-image'}/${env.ImageVersion ?? 'unknown-version'}`,
  arch: env.RUNNER_ARCH ?? process.arch,
  node: process.version,
})

const hashFileOrMissing = (absPath: string): string =>
  existsSync(absPath) ? sha256(readFileSync(absPath)) : 'missing'

const hashEnvFiles = (repoRoot: string, suite: Suite): string => {
  const dirs = [...new Set(['.', suite.root ?? '.'])]
  const parts = dirs.flatMap((dir) => {
    const abs = path.join(repoRoot, dir)
    const names = existsSync(abs) ? readdirSync(abs).filter((name) => name.startsWith('.env')) : []
    return names.sort().map((name) => `${dir}/${name}:${hashFileOrMissing(path.join(abs, name))}`)
  })
  return parts.length === 0 ? 'none' : sha256(parts.join('\n'))
}

const localToolchain = (repoRoot: string, suite: Suite, pnpmVersion: string): Toolchain => ({
  platform: `${process.platform}/${process.arch}`,
  node: process.version,
  pnpm: pnpmVersion,
  install: hashFileOrMissing(path.join(repoRoot, 'node_modules/.pnpm/lock.yaml')),
  env: hashEnvFiles(repoRoot, suite),
})

const readPnpmVersion = (repoRoot: string): string =>
  execFileSync('pnpm', ['--version'], {
    cwd: repoRoot,
    encoding: 'utf8',
    shell: process.platform === 'win32',
  }).trim()

const isLocalEntry = (value: unknown): value is LocalEntry =>
  typeof value === 'object' &&
  value !== null &&
  typeof Reflect.get(value, 'fingerprint') === 'string' &&
  typeof Reflect.get(value, 'head') === 'string' &&
  typeof Reflect.get(value, 'createdAt') === 'string'

const readLocalEvidence = (repoRoot: string): LocalStore => {
  const abs = path.join(repoRoot, LOCAL_EVIDENCE_REL)
  try {
    const parsed: unknown = JSON.parse(readFileSync(abs, 'utf8'))
    const entries = typeof parsed === 'object' && parsed !== null ? Object.entries(parsed) : []
    return Object.fromEntries(entries.filter(([, entry]) => isLocalEntry(entry)))
  } catch {
    return {}
  }
}

const writeLocalEvidence = (repoRoot: string, store: LocalStore): void => {
  const abs = path.join(repoRoot, LOCAL_EVIDENCE_REL)
  mkdirSync(path.dirname(abs), { recursive: true })
  writeFileSync(abs, `${JSON.stringify(store, null, 2)}\n`, 'utf8')
}

const resolveReference = (file: string, spec: string): string | null => {
  const clean = spec.split('?')[0] ?? ''
  if (clean.startsWith('@repo/')) {
    return path.posix.normalize(clean.slice('@repo/'.length))
  }
  if (clean.startsWith('./') || clean.startsWith('../')) {
    return path.posix.normalize(path.posix.join(path.posix.dirname(file), clean))
  }
  return null
}

const referencedTargets = (repoRoot: string, file: string): { spec: string; target: string }[] => {
  const abs = path.join(repoRoot, file)
  if (!SOURCE_FILE_REGEX.test(file) || !existsSync(abs)) {
    return []
  }
  const content = readFileSync(abs, 'utf8')
  const specs = [
    ...[...content.matchAll(STATIC_IMPORT_REGEX)].map((match) => match[1] ?? ''),
    ...[...content.matchAll(DYNAMIC_REFERENCE_REGEX)].map((match) => match[1] ?? match[2] ?? ''),
  ]
  return specs.flatMap((spec) => {
    const target = resolveReference(file, spec)
    return target === null ? [] : [{ spec, target }]
  })
}

const findSuiteUndeclared = (repoRoot: string, suite: Suite): UndeclaredReference[] => {
  const specs = suitePathspecs(suite)
  const queue = splitNul(git(repoRoot, ['ls-files', '-z', '--', suite.root ?? '.']))
  const seen = new Set(queue)
  const found: UndeclaredReference[] = []
  for (let file = queue.shift(); file !== undefined; file = queue.shift()) {
    const references = referencedTargets(repoRoot, file)
    const undeclared = references.filter(
      ({ target }) =>
        !specs.some((spec) => spec === '.' || target === spec || target.startsWith(`${spec}/`)),
    )
    found.push(...undeclared.map(({ spec, target }) => ({ suite: suite.name, file, spec, target })))
    const fresh = [...new Set(references.map(({ target }) => target))].filter((t) => !seen.has(t))
    fresh.forEach((target) => seen.add(target))
    queue.push(...fresh)
  }
  return found
}

const findUndeclaredReferences = (
  repoRoot: string,
  suites: readonly Suite[] = FAST_SUITES,
): UndeclaredReference[] =>
  suites
    .filter((suite) => suite.root !== null)
    .flatMap((suite) => findSuiteUndeclared(repoRoot, suite))

export {
  LOCAL_EVIDENCE_REL,
  SCHEMA,
  ciToolchain,
  findUndeclaredReferences,
  fingerprint,
  formatJst,
  git,
  listTreeInputs,
  listWorkingInputs,
  localToolchain,
  readLocalEvidence,
  readPnpmVersion,
  suitePathspecs,
  writeLocalEvidence,
}
export type { InputEntry, LocalEntry, LocalStore, Toolchain, UndeclaredReference }
