import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildReviewMessages,
  formatMarkdownReport,
  parseReviewVerdict,
  shouldSkipFileInDiff,
  truncateDiff,
} from './ai-pr-review.mjs'

test('shouldSkipFileInDiff filters lockfiles and binary assets to preserve AI credits', () => {
  assert.equal(shouldSkipFileInDiff('pnpm-lock.yaml'), true)
  assert.equal(shouldSkipFileInDiff('apps/client/src/plugins/skins/default/assets/tile.webp'), true)
  assert.equal(shouldSkipFileInDiff('apps/client/src/plugins/skins/default/assets/icon.svg'), true)
  assert.equal(
    shouldSkipFileInDiff('apps/client/src/plugins/games/qq-farm/model/crops.catalog.ts'),
    false,
  )
  assert.equal(shouldSkipFileInDiff('docs/non-tech-guide.md'), false)
})

test('truncateDiff preserves short diffs and truncates oversized diffs safely', () => {
  const shortResult = truncateDiff('hello', 100)
  assert.equal(shortResult.truncated, false)
  assert.equal(shortResult.text, 'hello')

  const longResult = truncateDiff('a'.repeat(200), 50)
  assert.equal(longResult.truncated, true)
  assert.match(longResult.text, /DIFF TRUNCATED AT 50 BYTES/)
})

test('parseReviewVerdict handles fenced JSON and normalizes fields', () => {
  const verdict = parseReviewVerdict(
    '```json\n{"status":"WARN","summary":"Check legacy save defaults.","findings":[{"severity":"HIGH","category":"edge-case","file":"apps/client/src/plugins/games/qq-farm/model/state.ts","message":"Missing default for new field."}]}\n```',
  )
  assert.equal(verdict.status, 'WARN')
  assert.equal(verdict.findings.length, 1)
  assert.equal(verdict.findings[0].severity, 'HIGH')
})

test('buildReviewMessages and formatMarkdownReport produce valid prompt and markdown table', () => {
  const messages = buildReviewMessages({
    rubric: 'Never break 16:9 containment.',
    prTitle: 'Add tulip variety',
    prBody: 'Adds a new flower.',
    changedFiles: ['apps/client/src/plugins/games/qq-farm/model/crops.catalog.ts'],
    diffText: '+ tulip2',
  })
  assert.equal(messages.length, 2)
  assert.match(messages[0].content, /Never break 16:9 containment/)

  const report = formatMarkdownReport(
    {
      status: 'PASS',
      summary: 'Looks clean.',
      findings: [],
    },
    { model: 'gemini-2.5-flash', truncated: false, reviewedCount: 1, skippedCount: 2 },
  )
  assert.match(report, /gather-ai-pr-review/)
  assert.match(report, /skipped 2 lockfile\/binary asset files/)
})
