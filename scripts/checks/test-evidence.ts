import { execFileSync, spawnSync } from 'node:child_process'
import {
  appendFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import {
  SCHEMA,
  ciToolchain,
  fingerprint,
  formatJst,
  git,
  listTreeInputs,
  suitePathspecs,
} from './test-fingerprint.ts'
import type { InputEntry, Toolchain } from './test-fingerprint.ts'
import { FAST_SUITES, TRUSTED_FILES, findSuite, jobName } from './test-inputs.ts'
import type { Suite } from './test-inputs.ts'

type EvidenceRecord = {
  schema: number
  suite: string
  fingerprint: string
  sha: string
  runId: number
  runAttempt: number
  job: string
  createdAt: string
  toolchain: Toolchain
  inputs: InputEntry[]
}
type ArtifactRef = {
  id: number
  name: string
  expired: boolean
  createdAt: string
  runId: number
  repositoryId: number
  headRepositoryId: number
}
type RunInfo = {
  id: number
  path: string
  event: string
  headSha: string
  headBranch: string
  url: string
}
type JobInfo = { name: string; conclusion: string | null; runAttempt: number }
type EvidenceApi = {
  listArtifacts: (name: string) => ArtifactRef[]
  listRunArtifacts: (runId: number) => ArtifactRef[]
  listSuccessfulRuns: (branch: string) => RunInfo[]
  getRun: (runId: number) => RunInfo
  listJobs: (runId: number) => JobInfo[]
  blobAt: (sha: string, file: string) => string | null
  downloadEvidence: (runId: number, name: string) => unknown
}
type Source = {
  runId: number
  url: string
  event: string
  branch: string
  sha: string
  createdAt: string
}
type Decision = {
  suite: string
  fingerprint: string
  action: 'run' | 'reuse'
  reason: string
  sources: Source[]
}
type PlanContext = {
  trustedBlobs: Readonly<Record<string, string>>
  reuseEnabled: boolean
  branches: readonly string[]
}
type SuiteState = { suite: Suite; fingerprint: string; inputs: InputEntry[]; toolchain: Toolchain }
type Lookup = { source: Source | null; rejections: string[] }

const WORKFLOW_PATH = '.github/workflows/deploy.yml'
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const MAX_LISTED_PATHS = 5

const short = (sha: string): string => sha.slice(0, 7)

const artifactNames = (suite: Suite, fp: string): string[] =>
  suite.shards > 1
    ? Array.from({ length: suite.shards }, (_, i) => `evidence-${suite.name}-${fp}-shard-${i + 1}`)
    : [`evidence-${suite.name}-${fp}`]

const isRecordObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isEvidenceRecord = (value: unknown): value is EvidenceRecord =>
  isRecordObject(value) &&
  value.schema === SCHEMA &&
  typeof value.suite === 'string' &&
  typeof value.fingerprint === 'string' &&
  typeof value.sha === 'string' &&
  typeof value.runId === 'number' &&
  typeof value.runAttempt === 'number' &&
  typeof value.job === 'string' &&
  isRecordObject(value.toolchain) &&
  Array.isArray(value.inputs)

const rejectArtifact = (
  api: EvidenceApi,
  ctx: PlanContext,
  expected: { suite: Suite; fp: string; shard: number },
  artifact: ArtifactRef,
): string | Source => {
  if (artifact.expired) return `run ${artifact.runId}: evidence expired`
  if (artifact.headRepositoryId !== artifact.repositoryId) return `run ${artifact.runId}: fork`
  const run = api.getRun(artifact.runId)
  if (run.path.split('@')[0] !== WORKFLOW_PATH) return `run ${run.id}: workflow ${run.path}`
  const drifted = TRUSTED_FILES.find(
    (file) => api.blobAt(run.headSha, file) !== ctx.trustedBlobs[file],
  )
  if (drifted) return `run ${run.id}: ${drifted} differs at ${short(run.headSha)}`
  const record = api.downloadEvidence(run.id, artifact.name)
  if (!isEvidenceRecord(record) || record.fingerprint !== expected.fp || record.runId !== run.id) {
    return `run ${run.id}: evidence content does not match`
  }
  const name = jobName(expected.suite, expected.shard)
  const job = api
    .listJobs(run.id)
    .find((j) => j.name === name && j.runAttempt === record.runAttempt)
  if (job?.conclusion !== 'success') return `run ${run.id}: job "${name}" not successful`
  return {
    runId: run.id,
    url: run.url,
    event: run.event,
    branch: run.headBranch,
    sha: record.sha,
    createdAt: record.createdAt,
  }
}

const lookupShard = (
  api: EvidenceApi,
  ctx: PlanContext,
  expected: { suite: Suite; fp: string; shard: number },
  name: string,
): Lookup => {
  const rejections: string[] = []
  const candidates = api.listArtifacts(name).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
  for (const artifact of candidates) {
    const result = rejectArtifact(api, ctx, expected, artifact)
    if (typeof result !== 'string') return { source: result, rejections }
    rejections.push(result)
  }
  return { source: null, rejections }
}

const findBaseline = (
  api: EvidenceApi,
  ctx: PlanContext,
  suite: Suite,
): { record: EvidenceRecord; run: RunInfo } | null => {
  for (const branch of ctx.branches) {
    for (const run of api.listSuccessfulRuns(branch).slice(0, 3)) {
      const artifact = api
        .listRunArtifacts(run.id)
        .find((a) => a.name.startsWith(`evidence-${suite.name}-`) && !a.expired)
      const record = artifact ? api.downloadEvidence(run.id, artifact.name) : null
      if (isEvidenceRecord(record)) return { record, run }
    }
  }
  return null
}

const changedPaths = (before: readonly InputEntry[], after: readonly InputEntry[]): string[] => {
  const old = new Map(before)
  const now = new Map(after)
  const keys = new Set([...old.keys(), ...now.keys()])
  return [...keys].filter((key) => old.get(key) !== now.get(key)).sort()
}

const changedTools = (before: Toolchain, after: Toolchain): string[] =>
  [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter((key) => before[key] !== after[key])
    .map((key) => `${key} ${before[key] ?? '-'} → ${after[key] ?? '-'}`)

const describeChange = (api: EvidenceApi, ctx: PlanContext, state: SuiteState): string => {
  const baseline = findBaseline(api, ctx, state.suite)
  if (!baseline) return 'no earlier evidence for this suite'
  const files = changedPaths(baseline.record.inputs, state.inputs)
  const tools = changedTools(baseline.record.toolchain, state.toolchain)
  const parts = [
    files.length > 0
      ? `inputs changed: ${files.slice(0, MAX_LISTED_PATHS).join(', ')}${files.length > MAX_LISTED_PATHS ? ` (+${files.length - MAX_LISTED_PATHS} more)` : ''}`
      : '',
    tools.length > 0 ? `toolchain changed: ${tools.join(', ')}` : '',
  ].filter(Boolean)
  const detail = parts.length > 0 ? parts.join('; ') : 'suite commands or evidence schema changed'
  return `${detail} (vs run ${baseline.run.id}, ${baseline.run.headBranch}@${short(baseline.record.sha)})`
}

const lookupSuite = (api: EvidenceApi, ctx: PlanContext, state: SuiteState): Decision => {
  const base = { suite: state.suite.name, fingerprint: state.fingerprint }
  const names = artifactNames(state.suite, state.fingerprint)
  const sources: Source[] = []
  for (const [index, name] of names.entries()) {
    const found = lookupShard(
      api,
      ctx,
      { suite: state.suite, fp: state.fingerprint, shard: index + 1 },
      name,
    )
    if (!found.source) {
      const reason =
        found.rejections.length > 0
          ? `evidence rejected: ${found.rejections.join('; ')}`
          : `no evidence for this fingerprint; ${describeChange(api, ctx, state)}`
      return { ...base, action: 'run', reason, sources: [] }
    }
    sources.push(found.source)
  }
  return { ...base, action: 'reuse', reason: 'identical inputs and toolchain', sources }
}

const decideSuite = (api: EvidenceApi, ctx: PlanContext, state: SuiteState): Decision => {
  const base = { suite: state.suite.name, fingerprint: state.fingerprint, sources: [] }
  if (!ctx.reuseEnabled) {
    return { ...base, action: 'run', reason: 'reuse disabled for manual dispatch' }
  }
  try {
    return lookupSuite(api, ctx, state)
  } catch (error) {
    const message = error instanceof Error ? error.message.split('\n')[0] : String(error)
    return { ...base, action: 'run', reason: `evidence lookup failed (${message}); rerunning` }
  }
}

const field = (value: unknown, key: string): unknown =>
  isRecordObject(value) ? value[key] : undefined
const text = (value: unknown, key: string): string => String(field(value, key) ?? '')
const count = (value: unknown, key: string): number => Number(field(value, key) ?? 0)
const list = (value: unknown, key: string): unknown[] => {
  const items = field(value, key)
  return Array.isArray(items) ? items : []
}

const toArtifact = (raw: unknown): ArtifactRef => ({
  id: count(raw, 'id'),
  name: text(raw, 'name'),
  expired: field(raw, 'expired') === true,
  createdAt: text(raw, 'created_at'),
  runId: count(field(raw, 'workflow_run'), 'id'),
  repositoryId: count(field(raw, 'workflow_run'), 'repository_id'),
  headRepositoryId: count(field(raw, 'workflow_run'), 'head_repository_id'),
})

const toRun = (raw: unknown): RunInfo => ({
  id: count(raw, 'id'),
  path: text(raw, 'path'),
  event: text(raw, 'event'),
  headSha: text(raw, 'head_sha'),
  headBranch: text(raw, 'head_branch'),
  url: text(raw, 'html_url'),
})

const memo = <T>(fn: (key: string) => T): ((key: string) => T) => {
  const cache = new Map<string, T>()
  return (key) => {
    if (!cache.has(key)) cache.set(key, fn(key))
    return cache.get(key) as T
  }
}

const createGhApi = (repo: string): EvidenceApi => {
  const gh = (args: readonly string[]): unknown =>
    JSON.parse(
      execFileSync('gh', ['api', ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }),
    )
  const query = (route: string, params: Record<string, string>): unknown =>
    gh(['-X', 'GET', route, ...Object.entries(params).flatMap(([k, v]) => ['-f', `${k}=${v}`])])
  const blob = memo((key) => {
    const [sha, file] = key.split('\0')
    try {
      return text(gh([`repos/${repo}/contents/${file}?ref=${sha}`]), 'sha') || null
    } catch {
      return null
    }
  })
  const run = memo((id) => toRun(gh([`repos/${repo}/actions/runs/${id}`])))
  const jobs = memo((id) =>
    list(
      query(`repos/${repo}/actions/runs/${id}/jobs`, { filter: 'all', per_page: '100' }),
      'jobs',
    ).map((raw): JobInfo => ({
      name: text(raw, 'name'),
      conclusion: typeof field(raw, 'conclusion') === 'string' ? text(raw, 'conclusion') : null,
      runAttempt: count(raw, 'run_attempt'),
    })),
  )
  return {
    listArtifacts: (name) =>
      list(query(`repos/${repo}/actions/artifacts`, { name, per_page: '20' }), 'artifacts').map(
        toArtifact,
      ),
    listRunArtifacts: (runId) =>
      list(
        query(`repos/${repo}/actions/runs/${runId}/artifacts`, { per_page: '100' }),
        'artifacts',
      ).map(toArtifact),
    listSuccessfulRuns: (branch) =>
      list(
        query(`repos/${repo}/actions/workflows/deploy.yml/runs`, {
          branch,
          status: 'success',
          per_page: '5',
        }),
        'workflow_runs',
      ).map(toRun),
    getRun: (runId) => run(String(runId)),
    listJobs: (runId) => jobs(String(runId)),
    blobAt: (sha, file) => blob(`${sha}\0${file}`),
    downloadEvidence: (runId, name) => {
      const dir = mkdtempSync(path.join(os.tmpdir(), 'gather-evidence-'))
      try {
        execFileSync('gh', ['run', 'download', String(runId), '-n', name, '-D', dir, '-R', repo], {
          stdio: 'ignore',
        })
        return JSON.parse(readFileSync(path.join(dir, 'evidence.json'), 'utf8'))
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    },
  }
}

const suiteState = (repoRoot: string, suite: Suite, toolchain: Toolchain): SuiteState => {
  const inputs = listTreeInputs(repoRoot, 'HEAD', suitePathspecs(suite))
  return { suite, inputs, toolchain, fingerprint: fingerprint(suite, inputs, toolchain) }
}

const trustedBlobs = (repoRoot: string): Record<string, string> =>
  Object.fromEntries(
    TRUSTED_FILES.map((file) => [file, git(repoRoot, ['rev-parse', `HEAD:${file}`]).trim()]),
  )

const sourceCell = (decision: Decision): string => {
  const first = decision.sources[0]
  if (!first) return '—'
  const runs = [...new Set(decision.sources.map((s) => `[run ${s.runId}](${s.url})`))].join(', ')
  return `${runs} · ${first.event} \`${first.branch}\` @ \`${short(first.sha)}\` · ${formatJst(first.createdAt)}`
}

const summaryMarkdown = (decisions: readonly Decision[]): string =>
  [
    '## Test evidence reuse',
    '',
    'A suite is reused only when every input file, the command list and the toolchain match a trusted successful run.',
    '',
    '| Suite | Decision | Fingerprint | Evidence source | Reason |',
    '| --- | --- | --- | --- | --- |',
    ...decisions.map(
      (d) =>
        `| ${d.suite} | ${d.action === 'reuse' ? 'reused' : 'run'} | \`${d.fingerprint.slice(0, 16)}\` | ${sourceCell(d)} | ${d.reason.replace(/\|/g, '\\|')} |`,
    ),
    '',
  ].join('\n')

const planOutputs = (decisions: readonly Decision[]): Record<string, string> => {
  const byName = new Map(decisions.map((d) => [d.suite, d]))
  const fast = decisions.filter((d) => FAST_SUITES.some((s) => s.name === d.suite))
  const reused = (name: string): string => String(byName.get(name)?.action === 'reuse')
  return {
    decisions: JSON.stringify(
      Object.fromEntries(
        decisions.map((d) => [d.suite, { fingerprint: d.fingerprint, action: d.action }]),
      ),
    ),
    checks_run_suites: fast
      .filter((d) => d.action === 'run')
      .map((d) => d.suite)
      .join(' '),
    reuse_checks: String(fast.length > 0 && fast.every((d) => d.action === 'reuse')),
    reuse_emulator: reused('emulator'),
    reuse_e2e: reused('e2e'),
    reuse_feature_e2e: reused('feature-e2e'),
  }
}

const writeGithubOutputs = (outputs: Record<string, string>): void => {
  const target = process.env.GITHUB_OUTPUT
  const lines = Object.entries(outputs).map(([key, value]) => `${key}=${value}`)
  if (target) appendFileSync(target, `${lines.join('\n')}\n`)
  console.log(lines.join('\n'))
}

const recordEvidence = (state: SuiteState, shard: number, outDir: string): string => {
  const name = artifactNames(state.suite, state.fingerprint)[shard - 1] ?? ''
  const record: EvidenceRecord = {
    schema: SCHEMA,
    suite: state.suite.name,
    fingerprint: state.fingerprint,
    sha: process.env.GITHUB_SHA ?? git(REPO_ROOT, ['rev-parse', 'HEAD']).trim(),
    runId: Number(process.env.GITHUB_RUN_ID ?? 0),
    runAttempt: Number(process.env.GITHUB_RUN_ATTEMPT ?? 1),
    job: jobName(state.suite, shard),
    createdAt: new Date().toISOString(),
    toolchain: state.toolchain,
    inputs: state.inputs,
  }
  const dir = path.join(outDir, name)
  mkdirSync(dir, { recursive: true })
  writeFileSync(path.join(dir, 'evidence.json'), `${JSON.stringify(record)}\n`, 'utf8')
  return name
}

const runCommands = (suite: Suite): boolean =>
  suite.commands.every((command) => {
    console.log(`\n==> [${suite.name}] ${command.join(' ')}`)
    const [bin = '', ...args] = command
    return (
      spawnSync(bin, args, {
        cwd: REPO_ROOT,
        stdio: 'inherit',
        shell: process.platform === 'win32',
      }).status === 0
    )
  })

const cliPlan = (suiteNames: string[], slugs: string[]): void => {
  const env = process.env
  const ctx: PlanContext = {
    trustedBlobs: trustedBlobs(REPO_ROOT),
    reuseEnabled: env.GITHUB_EVENT_NAME !== 'workflow_dispatch',
    branches: [
      ...new Set([env.GITHUB_HEAD_REF || env.GITHUB_REF_NAME || '', env.GITHUB_BASE_REF || 'main']),
    ].filter(Boolean),
  }
  const api = createGhApi(env.GITHUB_REPOSITORY ?? '')
  const decisions = suiteNames.map((name) =>
    decideSuite(api, ctx, suiteState(REPO_ROOT, findSuite(name, slugs), ciToolchain())),
  )
  const markdown = summaryMarkdown(decisions)
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, `${markdown}\n`)
  console.log(markdown)
  writeGithubOutputs(planOutputs(decisions))
}

const cliRun = (suiteNames: string[], outDir: string): void => {
  for (const name of suiteNames) {
    const suite = findSuite(name)
    const state = suiteState(REPO_ROOT, suite, ciToolchain())
    if (!runCommands(suite)) {
      console.error(`FAILED: ${suite.name}`)
      process.exit(1)
    }
    const key = `artifact_${suite.name.replace(/-/g, '_')}`
    writeGithubOutputs({ [key]: recordEvidence(state, 1, outDir) })
  }
}

const cliRecord = (name: string, shard: number, slugs: string[], outDir: string): void => {
  const state = suiteState(REPO_ROOT, findSuite(name, slugs), ciToolchain())
  writeGithubOutputs({ artifact: recordEvidence(state, shard, outDir) })
}

const words = (value: string | undefined): string[] => (value ?? '').split(/[\s,]+/).filter(Boolean)

const main = (): void => {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      suites: { type: 'string' },
      suite: { type: 'string' },
      shard: { type: 'string', default: '1' },
      'feature-slugs': { type: 'string' },
      out: { type: 'string', default: '.state/evidence' },
    },
  })
  const slugs = words(values['feature-slugs'])
  const outDir = path.resolve(REPO_ROOT, values.out)
  const commands: Record<string, () => void> = {
    plan: () => cliPlan(words(values.suites), slugs),
    run: () => cliRun(words(values.suites), outDir),
    record: () => cliRecord(values.suite ?? '', Number(values.shard), slugs, outDir),
  }
  const command = commands[positionals[0] ?? '']
  if (!command) {
    console.error(
      'Usage: test-evidence.ts <plan|run|record> [--suites a,b] [--suite x --shard n] [--feature-slugs "..."]',
    )
    process.exit(2)
  }
  command()
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main()
}

export { artifactNames, decideSuite, describeChange, planOutputs, summaryMarkdown }
export type {
  ArtifactRef,
  Decision,
  EvidenceApi,
  EvidenceRecord,
  JobInfo,
  PlanContext,
  RunInfo,
  SuiteState,
}
