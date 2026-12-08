import { execFileSync } from 'node:child_process'
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const IGNORED_DIFF_EXACT = new Set(['pnpm-lock.yaml', 'package-lock.json', 'yarn.lock'])
const IGNORED_DIFF_EXTENSIONS = new Set([
  '.png',
  '.webp',
  '.jpg',
  '.jpeg',
  '.gif',
  '.ico',
  '.svg',
  '.woff',
  '.woff2',
  '.mp3',
  '.wav',
])

const DEFAULT_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/openai'
const DEFAULT_MODEL = 'gemini-2.5-flash'
const DEFAULT_MAX_DIFF_BYTES = 48000

function normalizePosix(filePath) {
  return filePath.replace(/\\/g, '/').replace(/^\.\//, '')
}

function shouldSkipFileInDiff(filePath) {
  const normalized = normalizePosix(filePath)
  const base = path.posix.basename(normalized)
  if (IGNORED_DIFF_EXACT.has(base)) {
    return true
  }
  const ext = path.posix.extname(base).toLowerCase()
  return IGNORED_DIFF_EXTENSIONS.has(ext)
}

function truncateDiff(diffText, maxBytes = DEFAULT_MAX_DIFF_BYTES) {
  const buf = Buffer.from(diffText, 'utf8')
  if (buf.byteLength <= maxBytes) {
    return { text: diffText, truncated: false, byteLength: buf.byteLength }
  }
  const sliced = buf.subarray(0, maxBytes).toString('utf8')
  return {
    text: `${sliced}\n\n[DIFF TRUNCATED AT ${maxBytes} BYTES OF ${buf.byteLength} TOTAL BYTES]`,
    truncated: true,
    byteLength: buf.byteLength,
  }
}

function buildReviewMessages({ rubric, prTitle, prBody, changedFiles, diffText }) {
  const systemPrompt = [
    'You are a strict Pull Request reviewer for T3 Gather.',
    'Static checks (TypeScript, ESLint, dependency-cruiser, Prettier, unit tests, emulator tests, and regex safety scan) run separately for free.',
    'Focus ONLY on high-signal semantic issues that static checks miss:',
    '1. Requirement vs. implementation gaps: does the diff genuinely implement and test every original requirement claimed in the PR, and are all simplifications/gaps disclosed honestly in plain language?',
    '2. Code boundary protection: detect runtime boundary workarounds that bypass dependency-cruiser or plugin isolation (for example window.* globals, cross-plugin DOM coupling, duplicated kernel/Firebase state, or weakened boundary/checkignore rules).',
    '3. Edge cases and live-save compatibility: missing default fields for older production saves, numeric/quota caps, race conditions, cleanup leaks, or non-deterministic reducers.',
    '4. Subtle dangerous behaviors: Spark free-tier quota traps (high-frequency polling, doc bloat), authorization assumptions, or weakened security checks.',
    '5. Documentation quality: committed docs must be concise English following ASD-STE100 and must not include personal scratch notes.',
    '',
    'Project PR Gate Rubric:',
    rubric,
    '',
    'Respond with STRICT JSON only (no extra prose):',
    '{"status":"PASS|WARN|BLOCK","summary":"1-2 concise sentences","findings":[{"severity":"HIGH|MEDIUM|LOW","category":"requirements|boundary|edge-case|safety|docs","file":"path/or/general","message":"concrete actionable issue"}]}',
  ].join('\n')

  const userPrompt = [
    `PR Title: ${prTitle || '(none)'}`,
    '',
    'PR Description:',
    prBody || '(empty)',
    '',
    `Reviewed Files (${changedFiles.length}):`,
    changedFiles.map((file) => `- ${file}`).join('\n') || '(none)',
    '',
    'Unified Diff:',
    diffText || '(empty)',
  ].join('\n')

  return [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userPrompt },
  ]
}

function parseReviewVerdict(rawText) {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
  const parsed = JSON.parse(cleaned)
  const status = ['PASS', 'WARN', 'BLOCK'].includes(parsed.status) ? parsed.status : 'WARN'
  const summary = typeof parsed.summary === 'string' ? parsed.summary : 'AI review completed.'
  const findings = Array.isArray(parsed.findings)
    ? parsed.findings.map((item) => ({
        severity: ['HIGH', 'MEDIUM', 'LOW'].includes(item?.severity) ? item.severity : 'LOW',
        category: typeof item?.category === 'string' ? item.category : 'general',
        file: typeof item?.file === 'string' ? item.file : 'general',
        message: typeof item?.message === 'string' ? item.message : String(item ?? ''),
      }))
    : []
  return { status, summary, findings }
}

function formatMarkdownReport(verdict, { model, truncated, reviewedCount, skippedCount }) {
  const lines = [
    '<!-- gather-ai-pr-review -->',
    `## AI PR Semantic Review (\`${verdict.status}\`)`,
    '',
    verdict.summary,
    '',
    `- **Model:** \`${model}\``,
    `- **Files reviewed:** ${reviewedCount} (skipped ${skippedCount} lockfile/binary asset files to save credits)`,
  ]
  if (truncated) {
    lines.push('- **Note:** Diff was truncated at the configured byte budget.')
  }
  lines.push('')
  if (verdict.findings.length === 0) {
    lines.push('No semantic, edge-case, safety, or documentation issues flagged.')
  } else {
    lines.push('| Severity | Category | File | Finding |')
    lines.push('| --- | --- | --- | --- |')
    for (const finding of verdict.findings) {
      const safeMsg = finding.message.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ')
      lines.push(
        `| **${finding.severity}** | \`${finding.category}\` | \`${finding.file}\` | ${safeMsg} |`,
      )
    }
  }
  return `${lines.join('\n')}\n`
}

function parseCliArgs(argv) {
  let baseRef = 'origin/main'
  let outputPath = null
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--base' && argv[i + 1]) {
      baseRef = argv[i + 1]
      i += 1
    } else if (argv[i] === '--output' && argv[i + 1]) {
      outputPath = argv[i + 1]
      i += 1
    }
  }
  return { baseRef, outputPath }
}

async function runCli() {
  const apiKey = process.env.AI_REVIEW_API_KEY?.trim()
  if (!apiKey) {
    console.log('AI_REVIEW_API_KEY is not configured; skipping optional AI PR review.')
    return
  }

  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
  const { baseRef, outputPath } = parseCliArgs(process.argv.slice(2))
  const baseUrl = (process.env.AI_REVIEW_BASE_URL?.trim() || DEFAULT_BASE_URL).replace(/\/+$/, '')
  const model = process.env.AI_REVIEW_MODEL?.trim() || DEFAULT_MODEL
  const maxBytes =
    Number.parseInt(process.env.AI_REVIEW_MAX_DIFF_BYTES || '', 10) || DEFAULT_MAX_DIFF_BYTES
  const strict = process.env.AI_REVIEW_STRICT === 'true'

  const allChanged = execFileSync('git', ['diff', '--name-only', `${baseRef}...HEAD`], {
    cwd: repoRoot,
    encoding: 'utf8',
  })
    .trim()
    .split(/\r?\n/)
    .filter(Boolean)
    .map(normalizePosix)

  const reviewedFiles = allChanged.filter((file) => !shouldSkipFileInDiff(file))
  const skippedCount = allChanged.length - reviewedFiles.length
  if (reviewedFiles.length === 0) {
    console.log('No text/code files to review after filtering lockfiles and binary assets.')
    return
  }

  const rawDiff = execFileSync('git', ['diff', `${baseRef}...HEAD`, '--', ...reviewedFiles], {
    cwd: repoRoot,
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
  })
  const { text: diffText, truncated } = truncateDiff(rawDiff, maxBytes)

  const prGatePath = path.join(repoRoot, '.agents/skills/gather-pr-gate/SKILL.md')
  const rubric = existsSync(prGatePath) ? readFileSync(prGatePath, 'utf8') : ''

  const messages = buildReviewMessages({
    rubric,
    prTitle: process.env.PR_TITLE || '',
    prBody: process.env.PR_BODY || '',
    changedFiles: reviewedFiles,
    diffText,
  })

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      messages,
    }),
  })

  if (!response.ok) {
    const errText = await response.text()
    throw new Error(`AI review endpoint failed (${response.status}): ${errText.slice(0, 400)}`)
  }

  const payload = await response.json()
  const content = payload?.choices?.[0]?.message?.content
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error('AI review endpoint returned an empty response.')
  }

  const verdict = parseReviewVerdict(content)
  const report = formatMarkdownReport(verdict, {
    model,
    truncated,
    reviewedCount: reviewedFiles.length,
    skippedCount,
  })

  console.log(report)
  if (outputPath) {
    writeFileSync(outputPath, report, 'utf8')
  }
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${report}\n`, 'utf8')
  }

  const hasHigh = verdict.findings.some((finding) => finding.severity === 'HIGH')
  if (strict && (verdict.status === 'BLOCK' || hasHigh)) {
    process.exit(1)
  }
}

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isDirectExecution) {
  runCli().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error))
    process.exit(1)
  })
}

export {
  buildReviewMessages,
  formatMarkdownReport,
  parseReviewVerdict,
  shouldSkipFileInDiff,
  truncateDiff,
}
