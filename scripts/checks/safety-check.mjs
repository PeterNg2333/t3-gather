import { execFileSync } from 'node:child_process'
import { appendFileSync, existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const PROTECTED_PREFIXES = [
  '.agents/',
  '.githooks/',
  '.github/',
  'apps/firestore/',
  'apps/gather-agent/',
  'apps/t3-link/',
  'apps/client/src/kernel/',
  'apps/client/src/engine/',
  'apps/client/src/ui/',
  'apps/client/e2e/budget/',
  'scripts/checks/',
]

const PROTECTED_FILES = new Set([
  'AGENTS.md',
  'CLAUDE.md',
  'checkignore.json',
  'firebase.json',
  '.firebaserc',
  'package.json',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  'apps/client/package.json',
  'apps/client/eslint.config.js',
  'apps/client/.dependency-cruiser.cjs',
  'apps/client/vite.config.ts',
  'apps/client/playwright.config.ts',
  'apps/client/playwright.budget.config.ts',
  'apps/client/tsconfig.json',
  'apps/client/tsconfig.node.json',
  'apps/client/src/main.tsx',
  'apps/firestore/package.json',
  'apps/gather-agent/package.json',
  'apps/t3-link/package.json',
])

const SAFE_CONTRIBUTOR_PREFIXES = [
  'apps/client/src/plugins/skins/',
  'apps/client/src/plugins/games/',
  'apps/client/tests/plugins/skins/',
  'apps/client/tests/plugins/games/',
  'apps/client/e2e/ui/',
  'apps/client/e2e/verification/',
  'docs/',
]

const SAFE_CONTRIBUTOR_FILES = new Set([
  'README.md',
  'README.zh-TW.md',
  'TECH_README.md',
  'CONTRIBUTING.md',
])

const SCANNABLE_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.json',
  '.css',
  '.html',
  '.yml',
  '.yaml',
  '.tmpl',
])

const ALLOWLISTED_SUPPRESSIONS = new Map([
  [
    'apps/client/src/kernel/types.ts',
    ['// eslint-disable-next-line @typescript-eslint/no-explicit-any'],
  ],
])

function normalizePosix(filePath) {
  return filePath.replace(/\\/g, '/').replace(/^\.\//, '')
}

function classifyChangedPath(filePath) {
  const normalized = normalizePosix(filePath)
  if (
    PROTECTED_FILES.has(normalized) ||
    PROTECTED_PREFIXES.some((prefix) => normalized.startsWith(prefix))
  ) {
    return 'protected'
  }
  if (
    SAFE_CONTRIBUTOR_FILES.has(normalized) ||
    SAFE_CONTRIBUTOR_PREFIXES.some((prefix) => normalized.startsWith(prefix))
  ) {
    return 'safe-contributor'
  }
  return 'shared-feature'
}

function checkForbiddenTrackedFiles(files) {
  const violations = []
  for (const rawFile of files) {
    const file = normalizePosix(rawFile)
    const base = path.posix.basename(file)
    if (
      (base.startsWith('.env') && !base.endsWith('.example')) ||
      base === 'allowlist.local.json' ||
      base === 'share-policy.json' ||
      /^service-account.*\.json$/i.test(base) ||
      base.endsWith('.pem') ||
      base.endsWith('.key') ||
      file.startsWith('apps/firestore/.generated/') ||
      file.startsWith('.state/') ||
      file.startsWith('.docs/') ||
      file.startsWith('.scripts/')
    ) {
      violations.push({
        file,
        rule: 'forbidden-local-or-secret-file',
        message: `Sensitive or local-only file must not be committed: ${file}`,
      })
    }
  }
  return violations
}

function scanTextForHazards(rawFilePath, content) {
  const file = normalizePosix(rawFilePath)
  if (
    file === 'scripts/checks/safety-check.mjs' ||
    file === 'scripts/checks/safety-check.test.mjs'
  ) {
    return []
  }

  const violations = []
  const lines = content.split(/\r?\n/)
  const isClientSrc = file.startsWith('apps/client/src/')
  const isTestFile =
    file.startsWith('apps/client/tests/') ||
    file.startsWith('apps/client/e2e/') ||
    file.startsWith('apps/firestore/tests/') ||
    file.startsWith('apps/gather-agent/tests/') ||
    file.startsWith('apps/t3-link/tests/')

  const secretPatterns = [
    {
      rule: 'hardcoded-private-key',
      regex: /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
      message: 'Private key material detected in source file.',
    },
    {
      rule: 'hardcoded-google-api-key',
      regex: /\bAIza[0-9A-Za-z_-]{35}\b/,
      message: 'Hardcoded Google/Firebase API key detected.',
    },
    {
      rule: 'hardcoded-github-token',
      regex: /\b(?:ghp_[0-9A-Za-z]{36}|github_pat_[0-9A-Za-z_]{20,})\b/,
      message: 'Hardcoded GitHub token detected.',
    },
  ]

  const clientUnsafePatterns = [
    {
      rule: 'unsafe-dom-injection',
      regex: /\bdangerouslySetInnerHTML\b|\.(?:innerHTML|outerHTML)\s*=|\bdocument\.write\s*\(/,
      message: 'Unsafe raw HTML/DOM injection pattern is disallowed in client source.',
    },
    {
      rule: 'unsafe-dynamic-code-eval',
      regex: /\beval\s*\(|\bnew\s+Function\s*\(/,
      message: 'Dynamic code execution (eval/new Function) is disallowed in client source.',
    },
    {
      rule: 'unsafe-javascript-url',
      regex: /['"`]\s*javascript:/i,
      message: 'javascript: URLs are disallowed in client source.',
    },
    {
      rule: 'unsafe-node-import-in-client',
      regex: /from\s+['"](?:node:)?(?:child_process|fs|fs\/promises|net|tls)['"]/,
      message: 'Node OS/filesystem modules cannot be imported in browser client source.',
    },
  ]

  const suppressionPatterns = [
    {
      rule: 'rule-suppression',
      regex: /@ts-ignore\b|@ts-nocheck\b|@ts-expect-error\b|eslint-disable\b/,
      message: 'TypeScript or ESLint rule suppressions require maintainer allowlisting.',
    },
  ]

  const testBypassPatterns = [
    {
      rule: 'disabled-or-focused-test',
      regex: /\b(?:test|it|describe)\.(?:only|skip)\s*\(|\b(?:test|it)\.fixme\s*\(/,
      message: 'Focused (.only) or skipped (.skip/.fixme) tests must not be committed.',
    },
  ]

  const allowlistedLines = ALLOWLISTED_SUPPRESSIONS.get(file) ?? []

  lines.forEach((line, index) => {
    const lineNumber = index + 1
    const trimmed = line.trim()

    for (const pattern of secretPatterns) {
      if (pattern.regex.test(line)) {
        violations.push({ file, line: lineNumber, rule: pattern.rule, message: pattern.message })
      }
    }

    if (isClientSrc) {
      for (const pattern of clientUnsafePatterns) {
        if (pattern.regex.test(line)) {
          violations.push({ file, line: lineNumber, rule: pattern.rule, message: pattern.message })
        }
      }
    }

    if (file.startsWith('apps/')) {
      for (const pattern of suppressionPatterns) {
        if (pattern.regex.test(line) && !allowlistedLines.includes(trimmed)) {
          violations.push({ file, line: lineNumber, rule: pattern.rule, message: pattern.message })
        }
      }
    }

    if (isTestFile) {
      for (const pattern of testBypassPatterns) {
        if (pattern.regex.test(line)) {
          violations.push({ file, line: lineNumber, rule: pattern.rule, message: pattern.message })
        }
      }
    }
  })

  return violations
}

function matchesGlob(name, pattern) {
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')
  return new RegExp(`^${escaped}$`).test(name)
}

function validateFileStructure(repoRoot, policy) {
  const structure = policy?.fileStructure
  if (!structure || !structure.$root || !structure['/']) {
    return []
  }

  const rootRel = normalizePosix(structure.$root)
  const rootAbs = path.join(repoRoot, rootRel)
  if (!existsSync(rootAbs)) {
    return [
      {
        file: rootRel,
        rule: 'file-structure-root-missing',
        message: `Declared fileStructure root does not exist: ${rootRel}`,
      },
    ]
  }

  const violations = []

  function walk(absDir, relDir, node, inheritedAccepts) {
    const accepts = Array.isArray(node.$accepts) ? node.$accepts : inheritedAccepts
    const childrenSpec = node['/'] ?? {}
    const entries = readdirSync(absDir, { withFileTypes: true })

    for (const entry of entries) {
      const entryRel = `${relDir}/${entry.name}`
      const entryAbs = path.join(absDir, entry.name)
      const explicitSpec = childrenSpec[entry.name]

      if (entry.isDirectory()) {
        if (!explicitSpec) {
          violations.push({
            file: entryRel,
            rule: 'file-structure-undeclared-dir',
            message: `Directory ${entryRel} is not declared in checkignore.json fileStructure.`,
          })
          continue
        }
        walk(entryAbs, entryRel, explicitSpec, accepts)
        continue
      }

      if (explicitSpec !== undefined) {
        continue
      }

      const allowedByPattern =
        Array.isArray(accepts) && accepts.some((pattern) => matchesGlob(entry.name, pattern))
      if (!allowedByPattern) {
        violations.push({
          file: entryRel,
          rule: 'file-structure-disallowed-file',
          message: `File ${entryRel} is not allowed by checkignore.json fileStructure.`,
        })
      }
    }
  }

  walk(rootAbs, rootRel, structure, null)
  return violations
}

const LOWERCASE_FILE_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\.[a-z0-9]+(?:-[a-z0-9]+)*)*$/
const PASCAL_TSX_REGEX = /^[A-Z][A-Za-z0-9]*\.tsx$/
const PASCAL_SCENE_REGEX = /^[A-Z][A-Za-z0-9]*Scene\.ts$/
const LOWERCASE_TSX_EXCEPTIONS = new Set([
  'apps/client/src/main.tsx',
  'apps/client/src/ui/index.tsx',
])

function validateFileNaming(files) {
  const violations = []
  for (const rawFile of files) {
    const file = normalizePosix(rawFile)
    if (!file.startsWith('apps/client/src/')) {
      continue
    }
    const base = path.posix.basename(file)
    if (base.endsWith('.js') || base.endsWith('.mjs') || base.endsWith('.cjs')) {
      violations.push({
        file,
        rule: 'ts-first-client-src',
        message: `Use TypeScript (.ts/.tsx) instead of JavaScript inside apps/client/src/: ${file}`,
      })
      continue
    }
    if (base.endsWith('.tsx')) {
      if (!LOWERCASE_TSX_EXCEPTIONS.has(file) && !PASCAL_TSX_REGEX.test(base)) {
        violations.push({
          file,
          rule: 'file-naming-pascal-tsx',
          message: `React component files (*.tsx) must use PascalCase: ${file}`,
        })
      }
      continue
    }
    if (PASCAL_SCENE_REGEX.test(base)) {
      continue
    }
    if (!LOWERCASE_FILE_REGEX.test(base)) {
      violations.push({
        file,
        rule: 'file-naming-kebab-case',
        message: `Non-component/non-scene files under apps/client/src/ must use lowercase kebab-case: ${file}`,
      })
    }
  }
  return violations
}

function validateAgentSkills(repoRoot) {
  const skillsRoot = path.join(repoRoot, '.agents', 'skills')
  if (!existsSync(skillsRoot)) {
    return []
  }

  const violations = []
  const entries = readdirSync(skillsRoot, { withFileTypes: true })
  for (const entry of entries) {
    if (!entry.isDirectory()) {
      continue
    }
    const skillDir = path.join(skillsRoot, entry.name)
    const skillFileRel = `.agents/skills/${entry.name}/SKILL.md`
    const skillFileAbs = path.join(skillDir, 'SKILL.md')
    if (!existsSync(skillFileAbs)) {
      violations.push({
        file: skillFileRel,
        rule: 'agent-skill-missing-manifest',
        message: `Skill directory .agents/skills/${entry.name} must contain SKILL.md.`,
      })
      continue
    }

    const content = readFileSync(skillFileAbs, 'utf8')
    const frontmatterMatch = content.match(/^---\r?\n([\s\S]*?)\r?\n---/)
    if (!frontmatterMatch) {
      violations.push({
        file: skillFileRel,
        rule: 'agent-skill-missing-frontmatter',
        message: `${skillFileRel} must start with YAML frontmatter containing name and description.`,
      })
      continue
    }

    const fm = frontmatterMatch[1]
    if (!/^name:\s*\S+/m.test(fm) || !/^description:\s*\S+/m.test(fm)) {
      violations.push({
        file: skillFileRel,
        rule: 'agent-skill-invalid-frontmatter',
        message: `${skillFileRel} frontmatter must define non-empty name and description.`,
      })
    }

    const linkRegex = /\[[^\]]+\]\(([^)#\s]+)\)/g
    let match
    while ((match = linkRegex.exec(content)) !== null) {
      const target = match[1]
      if (/^https?:\/\//i.test(target) || target.startsWith('mailto:')) {
        continue
      }
      const resolved = path.resolve(skillDir, target)
      if (!existsSync(resolved)) {
        violations.push({
          file: skillFileRel,
          rule: 'agent-skill-broken-link',
          message: `Broken relative link in ${skillFileRel}: ${target}`,
        })
      }
    }
  }
  return violations
}

function cleanGitEnv() {
  const env = { ...process.env }
  for (const key of Object.keys(env)) {
    if (key.startsWith('GIT_')) {
      delete env[key]
    }
  }
  return env
}

function runGit(repoRoot, args, { trimLeading = true } = {}) {
  const out = execFileSync('git', args, { cwd: repoRoot, env: cleanGitEnv(), encoding: 'utf8' })
  return trimLeading ? out.trim() : out.trimEnd()
}

function parsePorcelainStatus(statusOut) {
  const files = []
  for (const line of statusOut.split(/\r?\n/).filter(Boolean)) {
    const rawPath = line.slice(3).trim()
    const finalPath = rawPath.includes(' -> ') ? rawPath.split(' -> ').at(-1) : rawPath
    if (finalPath) {
      files.push(normalizePosix(finalPath))
    }
  }
  return files
}

function listTrackedAndUntrackedFiles(repoRoot) {
  const out = runGit(repoRoot, ['ls-files', '--cached', '--others', '--exclude-standard'])
  return out ? [...new Set(out.split(/\r?\n/).filter(Boolean).map(normalizePosix))].sort() : []
}

function listChangedFiles(repoRoot, baseRef) {
  const changed = new Set()
  if (baseRef) {
    const diffOut = runGit(repoRoot, ['diff', '--name-only', `${baseRef}...HEAD`])
    for (const line of diffOut.split(/\r?\n/).filter(Boolean)) {
      changed.add(normalizePosix(line))
    }
  }
  const statusOut = runGit(repoRoot, ['status', '--porcelain', '-uall'], { trimLeading: false })
  for (const file of parsePorcelainStatus(statusOut)) {
    changed.add(file)
  }
  return [...changed].sort()
}

function runSafetyChecks({
  repoRoot,
  baseRef = null,
  strictContributor = false,
  writeGithubSummary = false,
}) {
  const trackedFiles = listTrackedAndUntrackedFiles(repoRoot)
  const violations = [...checkForbiddenTrackedFiles(trackedFiles)]

  for (const relPath of trackedFiles) {
    const ext = path.extname(relPath).toLowerCase()
    if (!SCANNABLE_EXTENSIONS.has(ext)) {
      continue
    }
    const absPath = path.join(repoRoot, relPath)
    if (!existsSync(absPath) || !statSync(absPath).isFile()) {
      continue
    }
    const content = readFileSync(absPath, 'utf8')
    violations.push(...scanTextForHazards(relPath, content))
  }

  const checkignorePath = path.join(repoRoot, 'checkignore.json')
  if (existsSync(checkignorePath)) {
    const policy = JSON.parse(readFileSync(checkignorePath, 'utf8'))
    violations.push(...validateFileStructure(repoRoot, policy))
  }

  violations.push(...validateFileNaming(trackedFiles))
  violations.push(...validateAgentSkills(repoRoot))

  const changedFiles = baseRef || strictContributor ? listChangedFiles(repoRoot, baseRef) : []
  const scope = {
    protected: [],
    'shared-feature': [],
    'safe-contributor': [],
  }
  for (const file of changedFiles) {
    scope[classifyChangedPath(file)].push(file)
  }

  if (strictContributor && scope.protected.length > 0) {
    for (const file of scope.protected) {
      violations.push({
        file,
        rule: 'restricted-contributor-path',
        message: `Tier 3 protected path modified under --strict-contributor mode: ${file}`,
      })
    }
  }

  if (writeGithubSummary && process.env.GITHUB_STEP_SUMMARY) {
    const lines = [
      '## PR Safety & Scope Audit',
      '',
      `- Static safety & layout violations: **${violations.length}**`,
      `- Tier 3 (Protected core/security/CI) files changed: **${scope.protected.length}**`,
      `- Tier 2 (Shared / core feature plugins) files changed: **${scope['shared-feature'].length}**`,
      `- Tier 1 (Safe contributor plugins/skins/docs) files changed: **${scope['safe-contributor'].length}**`,
      '',
    ]
    if (scope.protected.length > 0) {
      lines.push('### Tier 3 Protected Files (Maintainer Review Required)', '')
      for (const file of scope.protected) {
        lines.push(`- \`${file}\``)
      }
      lines.push('')
    }
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines.join('\n')}\n`, 'utf8')
  }

  return { violations, scope, scannedCount: trackedFiles.length }
}

function parseCliArgs(argv) {
  let baseRef = null
  let strictContributor = false
  let writeGithubSummary = false
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--base' && argv[i + 1]) {
      baseRef = argv[i + 1]
      i += 1
    } else if (arg === '--strict-contributor') {
      strictContributor = true
    } else if (arg === '--github-summary') {
      writeGithubSummary = true
    }
  }
  return { baseRef, strictContributor, writeGithubSummary }
}

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isDirectExecution) {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
  const options = parseCliArgs(process.argv.slice(2))
  const result = runSafetyChecks({ repoRoot, ...options })

  if (options.baseRef || options.strictContributor) {
    console.log(
      `Scope summary: protected=${result.scope.protected.length}, shared-feature=${result.scope['shared-feature'].length}, safe-contributor=${result.scope['safe-contributor'].length}`,
    )
    if (result.scope.protected.length > 0) {
      console.log('Protected Tier 3 files touched:')
      for (const file of result.scope.protected) {
        console.log(`  - ${file}`)
      }
    }
  }

  if (result.violations.length > 0) {
    console.error(`Safety check failed with ${result.violations.length} violation(s):`)
    for (const violation of result.violations) {
      const location = violation.line ? `${violation.file}:${violation.line}` : violation.file
      console.error(`  [${violation.rule}] ${location} — ${violation.message}`)
    }
    if (result.violations.some((item) => item.rule === 'restricted-contributor-path')) {
      console.error('\n[AGENT ACTION REQUIRED: TIER 3 BOUNDARY]')
      console.error('Do NOT bypass hooks with --no-verify.')
      console.error(
        'Keep contributor changes inside Tier 1 (apps/client/src/plugins/{skins,games}/, tests, e2e/ui/, e2e/verification/, docs/), or explain in plain language why a technical maintainer must approve this Tier 3 change.',
      )
    }
    process.exit(1)
  }

  console.log(`Safety check passed (${result.scannedCount} tracked files scanned, 0 violations).`)
}

export {
  checkForbiddenTrackedFiles,
  classifyChangedPath,
  parsePorcelainStatus,
  runSafetyChecks,
  scanTextForHazards,
  validateAgentSkills,
  validateFileNaming,
  validateFileStructure,
}
