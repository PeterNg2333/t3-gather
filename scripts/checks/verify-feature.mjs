import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PRIVATE_SNAPSHOT, resolveSnapshotPath } from '../../apps/firestore/scripts/seed-emulator.mjs'
import {
  PROOF_PATH_REL,
  VERIFICATION_DIR_REL,
  getCurrentTreeHash,
  readVerifyProof,
  validateContractFile,
} from './verification-gate.mjs'

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

const hasJavaRuntime = () => {
  const probe = spawnSync('java', ['-version'], { encoding: 'utf8' })
  if (probe.status !== 0) {
    return false
  }
  const output = `${probe.stdout ?? ''}\n${probe.stderr ?? ''}`
  const match = output.match(/version "(?:1\.)?(\d+)/)
  return Boolean(match && Number(match[1]) >= 21)
}

const isPortInUse = (port, host = '127.0.0.1') =>
  new Promise((resolve) => {
    const socket = net.createConnection({ port, host })
    socket.once('connect', () => {
      socket.destroy()
      resolve(true)
    })
    socket.once('error', () => {
      socket.destroy()
      resolve(false)
    })
  })

const findBusyEmulatorPorts = async () => {
  const ports = [9099, 8080, 9000]
  const busy = []
  for (const port of ports) {
    if (await isPortInUse(port)) {
      busy.push(port)
    }
  }
  return busy
}

const listScreenshots = (slug) => {
  const dir = path.join(REPO_ROOT, '.state', 'verify-screenshots', slug)
  if (!existsSync(dir)) {
    return []
  }
  return readdirSync(dir)
    .filter((name) => name.endsWith('.png'))
    .sort()
    .map((name) => `.state/verify-screenshots/${slug}/${name}`)
}

const saveProofEntry = (slug, entry) => {
  const proofAbs = path.join(REPO_ROOT, PROOF_PATH_REL)
  mkdirSync(path.dirname(proofAbs), { recursive: true })
  const existing = readVerifyProof(REPO_ROOT) ?? { schemaVersion: 1, features: {} }
  existing.schemaVersion = 1
  existing.features = existing.features ?? {}
  existing.features[slug] = entry
  writeFileSync(proofAbs, `${JSON.stringify(existing, null, 2)}\n`, 'utf8')
}

const parseCli = (argv) => {
  const flags = new Set(argv.filter((arg) => arg.startsWith('--')))
  const positional = argv.filter((arg) => !arg.startsWith('--'))
  return {
    slug: positional[0] ?? null,
    preferPrivate: flags.has('--private'),
    allowDraftCi: flags.has('--allow-draft-ci'),
  }
}

const { slug, preferPrivate, allowDraftCi } = parseCli(process.argv.slice(2))

if (!slug) {
  console.error('Usage: pnpm verify:feature <feature-slug> [--private] [--allow-draft-ci]')
  process.exit(1)
}

const contractRel = `${VERIFICATION_DIR_REL}/${slug}.verify.json`
const contractAbs = path.join(REPO_ROOT, contractRel)
if (!existsSync(contractAbs)) {
  console.error(`Missing verification contract: ${contractRel}`)
  console.error('Read .agents/skills/mc-verify-gather/SKILL.md and create the contract first.')
  process.exit(1)
}

const contractCheck = validateContractFile(REPO_ROOT, contractRel)
if (contractCheck.violations.length > 0) {
  console.error(`Verification contract ${contractRel} is invalid:`)
  for (const violation of contractCheck.violations) {
    console.error(`  [${violation.rule}] ${violation.message}`)
  }
  process.exit(1)
}

const contract = contractCheck.contract
const E2E_SPEC_PATH_REGEX = /^apps\/client\/e2e\/[a-z0-9/_-]+\.spec\.ts$/
const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

if (!SLUG_REGEX.test(slug)) {
  console.error(`Invalid feature slug "${slug}". Use lowercase kebab-case only.`)
  process.exit(1)
}
if (
  !E2E_SPEC_PATH_REGEX.test(contract.verification.e2eSpec) ||
  contract.verification.e2eSpec.includes('..')
) {
  console.error(`Unsafe E2E spec path in contract: ${contract.verification.e2eSpec}`)
  process.exit(1)
}

const treeHash = getCurrentTreeHash(REPO_ROOT)
const snapshotPath = resolveSnapshotPath({ preferPrivate })
const snapshotLabel =
  snapshotPath === PRIVATE_SNAPSHOT
    ? '.state/private-snapshot.json'
    : path.relative(REPO_ROOT, snapshotPath).replace(/\\/g, '/')

if (!hasJavaRuntime() || allowDraftCi) {
  if (!allowDraftCi) {
    console.error('[LOCAL_EMULATOR_UNAVAILABLE] Java 21+ is not installed on this machine.')
    console.error(
      'Option 1 (Recommended): Install Java 21 (Temurin) and re-run `pnpm verify:feature ' +
        slug +
        '`.',
    )
    console.error(
      'Option 2 (Draft PR CI Fallback): Run `pnpm verify:feature ' +
        slug +
        ' --allow-draft-ci`, open a Draft PR, and wait for CI E2E + screenshots before marking the PR ready.',
    )
    process.exit(1)
  }

  saveProofEntry(slug, {
    featureId: slug,
    e2eSpec: contract.verification.e2eSpec,
    treeHash,
    mode: 'ci-draft-pending',
    snapshotSource: snapshotLabel,
    screenshots: [],
    verifiedAt: new Date().toISOString(),
  })
  console.log(
    `Recorded ci-draft-pending proof for "${slug}" (tree ${treeHash.slice(0, 12)}). Open a Draft PR so CI runs E2E and posts screenshots for review.`,
  )
  process.exit(0)
}

const busyPorts = await findBusyEmulatorPorts()
if (busyPorts.length > 0) {
  console.error(
    `[EMULATOR_PORT_BUSY] Firebase emulator port(s) already in use on 127.0.0.1: ${busyPorts.join(', ')}.`,
  )
  console.error(
    `Stop your manually running \`pnpm emulators\` terminal first, then re-run \`pnpm verify:feature ${slug}\`.`,
  )
  process.exit(1)
}

const firestoreDir = path.join(REPO_ROOT, 'apps', 'firestore')
execFileSync(process.execPath, [path.join(firestoreDir, 'build-rules.mjs'), '--emulator'], {
  cwd: firestoreDir,
  stdio: 'inherit',
})

const firebaseCli = path.join(
  firestoreDir,
  'node_modules',
  'firebase-tools',
  'lib',
  'bin',
  'firebase.js',
)
const runnerArgs = [
  'scripts/checks/run-seeded-playwright.mjs',
  contract.verification.e2eSpec,
  slug,
  ...(preferPrivate ? ['--private'] : []),
]
const execCommand = `node ${runnerArgs.join(' ')}`

const run = spawnSync(
  process.execPath,
  [
    firebaseCli,
    'emulators:exec',
    '--project',
    'demo-t3-gather',
    '--only',
    'auth,firestore,database',
    execCommand,
  ],
  {
    cwd: REPO_ROOT,
    stdio: 'inherit',
  },
)

if (run.status !== 0) {
  console.error(`\n[verify:feature] Real-surface E2E failed for "${slug}".`)
  console.error(
    'Follow .agents/skills/mc-verify-gather/SKILL.md: decide whether this is a product regression (fix code) or intentional check drift (update spec + verification.driftReason).',
  )
  process.exit(run.status ?? 1)
}

const screenshots = listScreenshots(slug)
saveProofEntry(slug, {
  featureId: slug,
  e2eSpec: contract.verification.e2eSpec,
  treeHash,
  mode: 'local-emulator',
  snapshotSource: snapshotLabel,
  screenshots,
  verifiedAt: new Date().toISOString(),
})

console.log(`\n[verify:feature] PASSED for "${slug}" (tree ${treeHash.slice(0, 12)}).`)
if (screenshots.length > 0) {
  console.log('Captured real-surface screenshots:')
  for (const shot of screenshots) {
    console.log(`  - ${shot}`)
  }
  console.log(
    'AGENT CHECK: Inspect the screenshots and confirm visual quality + plain-language gaps with the contributor before pushing.',
  )
}
