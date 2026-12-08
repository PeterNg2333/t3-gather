import { describe, expect, test } from 'vitest'
import { createKernel } from '@/kernel/sdk.ts'
import { BUG_REPORT_CONFIG } from '@/plugins/bug-report/constants.ts'
import {
  buildGitHubIssueUrl,
  createScreenshotFilename,
  formatBugReportBody,
  summarizeUserAgent,
  validateScreenshotFile,
  type BugReportDiagnostics,
} from '@/plugins/bug-report/bug-report.helper.ts'
import { bugReportPlugin } from '@/plugins/bug-report/plugin.ts'

const SAMPLE_DIAGNOSTICS: BugReportDiagnostics = {
  buildId: '2026.12.08',
  skinId: 'default',
  area: 'office-lobby',
  displayMode: 'webpage',
  viewport: '1440x900',
  reporter: 'Peter Ng',
  userAgent: 'Mozilla/5.0 Chrome/130',
}

describe('bug report helpers', () => {
  test('builds a pre-filled GitHub issue URL with diagnostics and clipboard screenshot note', () => {
    const url = buildGitHubIssueUrl({
      title: 'Avatar freezes near coffee table',
      description: 'Walked east and could not move again.',
      hasScreenshot: true,
      screenshotAction: 'clipboard',
      diagnostics: SAMPLE_DIAGNOSTICS,
    })
    const parsed = new URL(url)
    expect(`${parsed.origin}${parsed.pathname}`).toBe(BUG_REPORT_CONFIG.githubIssuesNewUrl)
    expect(parsed.searchParams.get('labels')).toBe('bug')
    expect(parsed.searchParams.get('title')).toBe('Avatar freezes near coffee table')
    const body = parsed.searchParams.get('body') ?? ''
    expect(body).toContain('Walked east and could not move again.')
    expect(body).toContain('Screenshot copied to clipboard')
    expect(body).toContain('**Build:** 2026.12.08')
    expect(body).toContain('**Area:** office-lobby')
    expect(body).toContain('**Reporter:** Peter Ng')
  })

  test('formats download and no-screenshot variants cleanly', () => {
    const downloadBody = formatBugReportBody({
      title: 'Test',
      description: 'Details',
      hasScreenshot: true,
      screenshotAction: 'download',
      diagnostics: SAMPLE_DIAGNOSTICS,
    })
    expect(downloadBody).toContain('Screenshot downloaded')

    const noImageBody = formatBugReportBody({
      title: 'Test',
      description: '',
      hasScreenshot: false,
      screenshotAction: 'none',
      diagnostics: SAMPLE_DIAGNOSTICS,
    })
    expect(noImageBody).toContain('_No details provided._')
    expect(noImageBody).toContain('_No screenshot attached._')
  })

  test('caps oversized title and body so the generated GitHub URL stays within safe bounds', () => {
    const url = buildGitHubIssueUrl({
      title: 'A'.repeat(400),
      description: 'Bug detail with unicode 截圖 '.repeat(500),
      hasScreenshot: false,
      screenshotAction: 'none',
      diagnostics: SAMPLE_DIAGNOSTICS,
    })
    expect(url.length).toBeLessThanOrEqual(BUG_REPORT_CONFIG.maxUrlLength)
    const parsed = new URL(url)
    expect((parsed.searchParams.get('title') ?? '').length).toBeLessThanOrEqual(
      BUG_REPORT_CONFIG.maxTitleLength,
    )
    expect(parsed.searchParams.get('body')).toContain('Truncated to fit URL length limit')
  })

  test('validates screenshot MIME types and byte bounds', () => {
    expect(validateScreenshotFile({ type: 'image/png', size: 1024 })).toBeNull()
    expect(validateScreenshotFile({ type: 'image/jpeg', size: 2048 })).toBeNull()
    expect(validateScreenshotFile({ type: 'image/webp', size: 4096 })).toBeNull()
    expect(validateScreenshotFile({ type: 'image/svg+xml', size: 512 })).toMatch(
      /PNG, JPEG, or WebP/,
    )
    expect(validateScreenshotFile({ type: 'image/png', size: 0 })).toMatch(/smaller than 10 MB/)
    expect(
      validateScreenshotFile({ type: 'image/png', size: BUG_REPORT_CONFIG.maxImageBytes + 1 }),
    ).toMatch(/smaller than 10 MB/)
  })

  test('formats padded screenshot filenames and summarizes user agent safely', () => {
    const filename = createScreenshotFilename(new Date(2026, 0, 5, 9, 4, 7))
    expect(filename).toBe('t3-gather-bug-20260105-090407.png')
    expect(summarizeUserAgent('   ')).toBe('Unknown')
    expect(summarizeUserAgent('X'.repeat(300)).length).toBe(180)
  })

  test('registers the Report bug sidebar slot when booted in the kernel', () => {
    const kernel = createKernel({ initialSkinId: 'default' })
    try {
      kernel.host.boot([bugReportPlugin])
      const entry = kernel.host
        .getState()
        .slots.sidebar.find((slot) => slot.id === BUG_REPORT_CONFIG.panelId)
      expect(entry).toBeDefined()
      expect(entry?.label).toBe('Report bug')
      expect(entry?.order).toBe(BUG_REPORT_CONFIG.order)
    } finally {
      kernel.dispose()
    }
  })
})
