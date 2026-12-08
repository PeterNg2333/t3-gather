import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { appendFileSync, existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { cleanGitEnv, resolveDefaultBaseRef } from './base-ref.mjs'

const VERIFICATION_DIR_REL = 'apps/client/e2e/verification'
const PROOF_PATH_REL = '.state/verify-proof.json'
const PLACEHOLDER_REGEX = /\b(?:tbd|todo|fixme|placeholder|lorem ipsum|coming soon)\b/i
const SLUG_FILE_REGEX = /^([a-z0-9]+(?:-[a-z0-9]+)*)\.verify\.json$/
const E2E_SPEC_PATH_REGEX = /^apps\/client\/e2e\/[a-z0-9/_-]+\.spec\.ts$/
const NEGATIVE_OR_BOUNDARY_ASSERTION_REGEX =
  /\b(?:toBeDisabled|toBeHidden|not\.to[A-Z]\w*|toHaveCount\s*\(\s*0\s*\)|rejects|toThrow|toBeLessThanOrEqual|toBeGreaterThanOrEqual|scrollWidth\s*<=\s*clientWidth)\b/
const TIER1_PLUGIN_PREFIXES = ['apps/client/src/plugins/games/', 'apps/client/src/plugins/skins/']
const TIER1_SOURCE_EXT_REGEX = /\.(?:ts|tsx|css)$/

const normalizePosix = (filePath) => filePath.replace(/\\/g, '/').replace(/^\.\//, '')

const runGit = (repoRoot, args, { allowFail = false, trimLeading = true } = {}) => {
  try {
    const out = execFileSync('git', args, {
      cwd: repoRoot,
      env: cleanGitEnv(),
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    return trimLeading ? out.trim() : out.trimEnd()
  } catch (error) {
    if (allowFail) {
      return ''
    }
    throw error
  }
}

const parsePorcelainPaths = (statusOut) => {
  const files = []
  for (const line of statusOut.split(/\r?\n/).filter(Boolean)) {
    const raw = line.slice(3).trim()
    const finalPath = raw.includes(' -> ') ? raw.split(' -> ').at(-1) : raw
    if (finalPath) {
      files.push(normalizePosix(finalPath))
    }
  }
  return files
}

const listChangedFiles = (repoRoot, baseRef) => {
  const changed = new Set()
  if (baseRef) {
    const diffOut = runGit(repoRoot, ['diff', '--name-only', `${baseRef}...HEAD`], { allowFail: true })
    for (const line of diffOut.split(/\r?\n/).filter(Boolean)) {
      changed.add(normalizePosix(line))
    }
  }
  const statusOut = runGit(repoRoot, ['status', '--porcelain', '-uall'], {
    allowFail: true,
    trimLeading: false,
  })
  for (const file of parsePorcelainPaths(statusOut)) {
    changed.add(file)
  }
  return [...changed].sort()
}

const getCurrentTreeHash = (repoRoot, baseRef = resolveDefaultBaseRef(repoRoot)) => {
  const hash = createHash('sha256')
  const mergeBase = runGit(repoRoot, ['merge-base', baseRef, 'HEAD'], { allowFail: true }) || 'local'
  hash.update(`base:${mergeBase}\n`)
  const changed = listChangedFiles(repoRoot, baseRef).filter(
    (file) =>
      file.startsWith('apps/') &&
      !file.startsWith('apps/firestore/.generated/') &&
      !file.includes('/dist/') &&
      !file.includes('/test-results/'),
  )
  for (const relPath of changed) {
    const absPath = path.join(repoRoot, relPath)
    hash.update(`file:${relPath}\0`)
    if (existsSync(absPath) && statSync(absPath).isFile()) {
      hash.update(readFileSync(absPath))
    } else {
      hash.update('DELETED')
    }
    hash.update('\n')
  }
  return hash.digest('hex')
}

const readVerifyProof = (repoRoot) => {
  const proofAbs = path.join(repoRoot, PROOF_PATH_REL)
  if (!existsSync(proofAbs)) {
    return null
  }
  try {
    return JSON.parse(readFileSync(proofAbs, 'utf8'))
  } catch {
    return null
  }
}

const checkTextField = (violations, file, fieldPath, value, minLength = 15) => {
  if (typeof value !== 'string' || value.trim().length < minLength) {
    violations.push({
      file,
      rule: 'verification-contract-field',
      message: `${fieldPath} must be a clear plain-language string of at least ${minLength} characters.`,
    })
    return
  }
  if (PLACEHOLDER_REGEX.test(value)) {
    violations.push({
      file,
      rule: 'verification-contract-placeholder',
      message: `${fieldPath} must not contain placeholder text (TBD/TODO/FIXME).`,
    })
  }
}

const validateContractFile = (repoRoot, relPath) => {
  const file = normalizePosix(relPath)
  const base = path.posix.basename(file)
  const violations = []
  const slugMatch = base.match(SLUG_FILE_REGEX)
  if (!slugMatch) {
    violations.push({
      file,
      rule: 'verification-contract-name',
      message: `Verification contract filename must use kebab-case "<feature-id>.verify.json": ${file}`,
    })
    return { contract: null, violations }
  }

  let contract
  try {
    contract = JSON.parse(readFileSync(path.join(repoRoot, file), 'utf8'))
  } catch (error) {
    violations.push({
      file,
      rule: 'verification-contract-json',
      message: `Invalid JSON in ${file}: ${error.message}`,
    })
    return { contract: null, violations }
  }

  if (contract.schemaVersion !== 1) {
    violations.push({
      file,
      rule: 'verification-contract-schema',
      message: `schemaVersion must be 1 in ${file}.`,
    })
  }
  if (contract.featureId !== slugMatch[1]) {
    violations.push({
      file,
      rule: 'verification-contract-id',
      message: `featureId ("${contract.featureId}") must match filename slug ("${slugMatch[1]}").`,
    })
  }
  if (!Array.isArray(contract.ownerPaths) || contract.ownerPaths.length === 0) {
    violations.push({
      file,
      rule: 'verification-contract-owners',
      message: `ownerPaths must list at least one plugin path under apps/client/src/plugins/.`,
    })
  } else {
    for (const ownerPath of contract.ownerPaths) {
      if (typeof ownerPath !== 'string' || !ownerPath.startsWith('apps/client/src/plugins/')) {
        violations.push({
          file,
          rule: 'verification-contract-owners',
          message: `ownerPath "${ownerPath}" must start with apps/client/src/plugins/.`,
        })
      }
    }
  }

  const journey = contract.userJourney ?? {}
  checkTextField(violations, file, 'userJourney.entryPoint', journey.entryPoint)
  checkTextField(violations, file, 'userJourney.action', journey.action)
  checkTextField(violations, file, 'userJourney.expectedObservation', journey.expectedObservation)

  const guardrails = contract.guardrails ?? {}
  checkTextField(violations, file, 'guardrails.maxBounds', guardrails.maxBounds)
  checkTextField(violations, file, 'guardrails.legacySaveBehavior', guardrails.legacySaveBehavior)
  checkTextField(violations, file, 'guardrails.otherPlayersView', guardrails.otherPlayersView)
  checkTextField(violations, file, 'guardrails.viewportCheck', guardrails.viewportCheck)

  const verification = contract.verification ?? {}
  const e2eSpec =
    typeof verification.e2eSpec === 'string' ? normalizePosix(verification.e2eSpec) : ''
  let specText = ''
  if (!E2E_SPEC_PATH_REGEX.test(e2eSpec) || e2eSpec.includes('..')) {
    violations.push({
      file,
      rule: 'verification-contract-e2e',
      message: `verification.e2eSpec must be a safe relative path under apps/client/e2e/**/*.spec.ts with no traversal or shell characters.`,
    })
  } else {
    const specAbs = path.join(repoRoot, e2eSpec)
    if (!existsSync(specAbs)) {
      violations.push({
        file,
        rule: 'verification-contract-e2e-missing',
        message: `Referenced E2E spec does not exist: ${e2eSpec}`,
      })
    } else {
      specText = readFileSync(specAbs, 'utf8')
      if (!/\bexpect\s*\(/.test(specText)) {
        violations.push({
          file: e2eSpec,
          rule: 'verification-e2e-no-assertions',
          message: `Referenced E2E spec ${e2eSpec} must contain real expect() assertions.`,
        })
      } else if (!NEGATIVE_OR_BOUNDARY_ASSERTION_REGEX.test(specText)) {
        violations.push({
          file: e2eSpec,
          rule: 'verification-e2e-no-negative-assertion',
          message: `Referenced E2E spec ${e2eSpec} must include at least one negative or boundary assertion (e.g. toBeDisabled, not.to*, toHaveCount(0), rejects, or viewport bounds) to verify controlledFailureCase.`,
        })
      }
    }
  }

  checkTextField(
    violations,
    file,
    'verification.controlledFailureCase',
    verification.controlledFailureCase,
  )
  if (!Array.isArray(verification.snapshotAccounts) || verification.snapshotAccounts.length === 0) {
    violations.push({
      file,
      rule: 'verification-contract-accounts',
      message: `verification.snapshotAccounts must list at least one seeded test account.`,
    })
  } else if (specText) {
    const aliases = verification.snapshotAccounts
      .filter((entry) => typeof entry === 'string' && entry.includes('@'))
      .map((entry) => entry.split('@')[0].toLowerCase())
    const usesDeclaredAccount = aliases.some(
      (alias) => specText.includes(`'${alias}'`) || specText.includes(`"${alias}"`) || specText.includes(`${alias}@`),
    )
    if (aliases.length > 0 && !usesDeclaredAccount) {
      violations.push({
        file,
        rule: 'verification-contract-accounts-unused',
        message: `None of the declared snapshotAccounts (${verification.snapshotAccounts.join(', ')}) are referenced in ${e2eSpec}.`,
      })
    }
  }
  if (verification.status !== 'in-sync' && verification.status !== 'updated') {
    violations.push({
      file,
      rule: 'verification-contract-status',
      message: `verification.status must be "in-sync" or "updated".`,
    })
  }
  checkTextField(violations, file, 'verification.changeNote', verification.changeNote, 10)

  return { contract, violations }
}

const listAllContracts = (repoRoot) => {
  const dirAbs = path.join(repoRoot, VERIFICATION_DIR_REL)
  if (!existsSync(dirAbs)) {
    return []
  }
  const entries = readdirSync(dirAbs, { withFileTypes: true })
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
    .map((entry) => `${VERIFICATION_DIR_REL}/${entry.name}`)
    .sort()
}

const countAssertionDelta = (repoRoot, baseRef, e2eSpec) => {
  if (!baseRef) {
    return { added: 0, removed: 0 }
  }
  const diffCommitted = runGit(repoRoot, ['diff', '-U0', `${baseRef}...HEAD`, '--', e2eSpec], {
    allowFail: true,
    trimLeading: false,
  })
  const diffWorking = runGit(repoRoot, ['diff', '-U0', '--', e2eSpec], {
    allowFail: true,
    trimLeading: false,
  })
  const combined = `${diffCommitted}\n${diffWorking}`
  let added = 0
  let removed = 0
  for (const line of combined.split(/\r?\n/)) {
    if (line.startsWith('+') && !line.startsWith('+++') && /\bexpect\s*\(/.test(line)) {
      added += 1
    } else if (line.startsWith('-') && !line.startsWith('---') && /\bexpect\s*\(/.test(line)) {
      removed += 1
    }
  }
  return { added, removed }
}

const matchesOwnerPath = (file, ownerPath) => {
  const normalized = normalizePosix(ownerPath)
  if (normalized.endsWith('/')) {
    return file.startsWith(normalized)
  }
  return file === normalized || file.startsWith(`${normalized}/`)
}

const runVerificationGate = ({
  repoRoot,
  baseRef = null,
  requireProof = false,
  writeGithubSummary = false,
}) => {
  const contractFiles = listAllContracts(repoRoot)
  const violations = []
  const validContracts = []
  const notices = []

  for (const relPath of contractFiles) {
    const checked = validateContractFile(repoRoot, relPath)
    violations.push(...checked.violations)
    if (checked.contract && checked.violations.length === 0) {
      validContracts.push({ relPath, contract: checked.contract })
    }
  }

  const changedFiles = baseRef ? listChangedFiles(repoRoot, baseRef) : []
  const changedTier1Sources = changedFiles.filter(
    (file) =>
      TIER1_PLUGIN_PREFIXES.some((prefix) => file.startsWith(prefix)) &&
      TIER1_SOURCE_EXT_REGEX.test(file) &&
      existsSync(path.join(repoRoot, file)),
  )

  const affectedFeatures = new Map()
  const uncoveredFiles = []

  for (const file of changedTier1Sources) {
    const matched = validContracts.filter(({ contract }) =>
      contract.ownerPaths.some((owner) => matchesOwnerPath(file, owner)),
    )
    if (matched.length === 0) {
      uncoveredFiles.push(file)
    } else {
      for (const item of matched) {
        affectedFeatures.set(item.contract.featureId, item)
      }
    }
  }

  const specOwners = new Map()
  for (const item of validContracts) {
    const spec = normalizePosix(item.contract.verification.e2eSpec)
    if (specOwners.has(spec)) {
      violations.push({
        file: item.relPath,
        rule: 'verification-contract-duplicate-spec',
        message: `${spec} is already claimed by "${specOwners.get(spec)}". Each feature contract must bind its own dedicated E2E spec.`,
      })
    } else {
      specOwners.set(spec, item.contract.featureId)
    }
  }

  for (const file of changedFiles) {
    for (const item of validContracts) {
      if (
        (file.startsWith(`${VERIFICATION_DIR_REL}/`) &&
          file.endsWith('.verify.json') &&
          item.relPath === file) ||
        file === normalizePosix(item.contract.verification.e2eSpec)
      ) {
        affectedFeatures.set(item.contract.featureId, item)
      }
    }
  }

  if (uncoveredFiles.length > 0) {
    for (const file of uncoveredFiles) {
      violations.push({
        file,
        rule: 'missing-verification-contract',
        message: `Tier 1 plugin file is not covered by any ${VERIFICATION_DIR_REL}/*.verify.json contract.`,
      })
    }
  }

  const driftWarnings = []
  for (const { relPath, contract } of affectedFeatures.values()) {
    const delta = countAssertionDelta(repoRoot, baseRef, contract.verification.e2eSpec)
    if (delta.removed > delta.added) {
      const driftReason = contract.verification.driftReason
      if (
        typeof driftReason !== 'string' ||
        driftReason.trim().length < 15 ||
        PLACEHOLDER_REGEX.test(driftReason)
      ) {
        violations.push({
          file: relPath,
          rule: 'e2e-assertion-weakened',
          message: `${contract.verification.e2eSpec} removed ${delta.removed} expect() assertion(s) while adding ${delta.added}. Never hide regressions: fix product code or explain the intentional spec change in verification.driftReason.`,
        })
      } else {
        driftWarnings.push({
          featureId: contract.featureId,
          e2eSpec: contract.verification.e2eSpec,
          removed: delta.removed,
          added: delta.added,
          driftReason,
        })
      }
    }
  }

  if (requireProof && affectedFeatures.size > 0) {
    const proof = readVerifyProof(repoRoot)
    const currentHash = getCurrentTreeHash(repoRoot, baseRef ?? resolveDefaultBaseRef(repoRoot))
    for (const { contract } of affectedFeatures.values()) {
      const entry = proof?.features?.[contract.featureId]
      if (!entry) {
        violations.push({
          file: PROOF_PATH_REL,
          rule: 'missing-real-surface-proof',
          message: `Missing local real-surface verification proof for "${contract.featureId}". Run \`pnpm verify:feature ${contract.featureId}\` before pushing.`,
        })
      } else if (entry.treeHash !== currentHash) {
        violations.push({
          file: PROOF_PATH_REL,
          rule: 'stale-real-surface-proof',
          message: `Verification proof for "${contract.featureId}" is stale after recent edits. Re-run \`pnpm verify:feature ${contract.featureId}\` before pushing.`,
        })
      } else if (entry.mode === 'ci-draft-pending') {
        notices.push(
          `Feature "${contract.featureId}" uses ci-draft-pending proof (no local Java). Open a Draft PR and confirm CI E2E + screenshots before marking Ready for Review.`,
        )
      }
    }
  }

  if (writeGithubSummary && process.env.GITHUB_STEP_SUMMARY) {
    const lines = [
      '## Feature Verification Gate (`mc-verify-gather`)',
      '',
      `- Verification contracts validated: **${contractFiles.length}**`,
      `- Affected feature contracts: **${affectedFeatures.size}**${affectedFeatures.size > 0 ? ` (${[...affectedFeatures.keys()].join(', ')})` : ''}`,
      `- Violations: **${violations.length}**`,
      '',
    ]
    if (driftWarnings.length > 0) {
      lines.push('### Intentional Test Assertion Changes (Check Drift Review)', '')
      for (const item of driftWarnings) {
        lines.push(
          `- **${item.featureId}** (\`${item.e2eSpec}\`, -${item.removed}/+${item.added} \`expect()\`): ${item.driftReason}`,
        )
      }
      lines.push('')
    }
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines.join('\n')}\n`, 'utf8')
  }

  return {
    contracts: validContracts.map((item) => item.contract),
    affectedFeatures: [...affectedFeatures.keys()],
    affectedSpecs: [...affectedFeatures.values()].map((item) => item.contract.verification.e2eSpec),
    driftWarnings,
    notices,
    violations,
  }
}

const printAgentGuidance = (violations, affectedFeatures) => {
  const rules = new Set(violations.map((item) => item.rule))
  if (rules.has('missing-verification-contract')) {
    console.error('\n[AGENT ACTION REQUIRED: CREATE VERIFICATION CONTRACT]')
    console.error('1. Read .agents/skills/mc-verify-gather/SKILL.md.')
    console.error('2. Do NOT fabricate answers for the user. Ask the contributor 4 plain-language questions:')
    console.error('   - What should happen after reload and when legacy@team.example.com opens this feature?')
    console.error('   - What is the max bound/cap so free-tier quotas and UI layout stay safe?')
    console.error('   - What do other teammates (bob@example.com) see, and how does it fit a compact 16:9 screen?')
    console.error('   - What invalid or unauthorized action must be safely blocked (controlled failing case)?')
    console.error(
      '3. Add apps/client/e2e/verification/<slug>.verify.json and apps/client/e2e/ui/<slug>.spec.ts.',
    )
    console.error('4. Run `pnpm verify:feature <slug>` and inspect the screenshots with the contributor.')
  }
  if (rules.has('e2e-assertion-weakened')) {
    console.error('\n[AGENT ACTION REQUIRED: MAINTAIN VERIFICATION DRIFT CHECK]')
    console.error('Follow .agents/skills/mc-verify-gather/SKILL.md ($mc-maintain-verification):')
    console.error('Never delete or weaken E2E assertions to hide a product regression.')
    console.error(
      'If the user intentionally changed product behavior, document why in verification.driftReason.',
    )
  }
  if (rules.has('missing-real-surface-proof') || rules.has('stale-real-surface-proof')) {
    const target = affectedFeatures[0] ?? '<slug>'
    console.error('\n[AGENT ACTION REQUIRED: REAL-SURFACE PROOF BEFORE PUSH]')
    console.error(`Run \`pnpm verify:feature ${target}\` to exercise the real browser UI against the seeded emulator.`)
    console.error(
      `If Java is unavailable locally, run \`pnpm verify:feature ${target} --allow-draft-ci\` and open a Draft PR so CI runs E2E and posts screenshots.`,
    )
    console.error('Do NOT bypass git hooks with --no-verify.')
  }
}

const parseCliArgs = (argv) => {
  let baseRef = null
  let requireProof = false
  let writeGithubSummary = false
  let printAffectedSpecs = false
  let printAffectedFeatures = false
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--base' && argv[i + 1]) {
      baseRef = argv[i + 1]
      i += 1
    } else if (argv[i] === '--require-proof') {
      requireProof = true
    } else if (argv[i] === '--github-summary') {
      writeGithubSummary = true
    } else if (argv[i] === '--print-affected-specs') {
      printAffectedSpecs = true
    } else if (argv[i] === '--print-affected-features') {
      printAffectedFeatures = true
    }
  }
  return {
    baseRef,
    requireProof,
    writeGithubSummary,
    printAffectedSpecs,
    printAffectedFeatures,
  }
}

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isDirectExecution) {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
  const options = parseCliArgs(process.argv.slice(2))
  const resolvedBase = options.baseRef ?? (options.requireProof ? resolveDefaultBaseRef(repoRoot) : null)
  const result = runVerificationGate({ repoRoot, ...options, baseRef: resolvedBase })

  if (options.printAffectedSpecs) {
    console.log(result.affectedSpecs.join('\n'))
    process.exit(0)
  }
  if (options.printAffectedFeatures) {
    console.log(result.affectedFeatures.join('\n'))
    process.exit(0)
  }

  for (const notice of result.notices) {
    console.warn(`[NOTICE] ${notice}`)
  }

  if (result.violations.length > 0) {
    console.error(`Verification gate failed with ${result.violations.length} violation(s):`)
    for (const violation of result.violations) {
      console.error(`  [${violation.rule}] ${violation.file} — ${violation.message}`)
    }
    printAgentGuidance(result.violations, result.affectedFeatures)
    process.exit(1)
  }

  console.log(
    `Verification gate passed (${result.contracts.length} contract(s), ${result.affectedFeatures.length} affected feature(s), 0 violations).`,
  )
}

export {
  PROOF_PATH_REL,
  VERIFICATION_DIR_REL,
  getCurrentTreeHash,
  listAllContracts,
  readVerifyProof,
  runVerificationGate,
  validateContractFile,
}
