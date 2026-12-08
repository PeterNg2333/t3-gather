import { BUG_REPORT_CONFIG } from './constants.ts'

interface BugReportDiagnostics {
  buildId: string
  skinId: string
  area: string
  displayMode: string
  viewport: string
  reporter: string
  userAgent: string
}

interface BugReportDraft {
  title: string
  description: string
  hasScreenshot: boolean
  screenshotAction: 'clipboard' | 'download' | 'none'
  diagnostics: BugReportDiagnostics
}

const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp'])

const clampText = (value: string, maxLength: number): string => {
  const trimmed = value.trim()
  if (trimmed.length <= maxLength) return trimmed
  return `${trimmed.slice(0, Math.max(0, maxLength - 3))}...`
}

const buildScreenshotNote = (action: BugReportDraft['screenshotAction']): string => {
  if (action === 'clipboard') {
    return '_Screenshot copied to clipboard — press Ctrl+V / Cmd+V here to attach it._'
  }
  if (action === 'download') {
    return '_Screenshot downloaded — drag and drop the PNG file here to attach it._'
  }
  return '_No screenshot attached._'
}

const formatBugReportBody = (draft: BugReportDraft): string => {
  const description = clampText(draft.description, BUG_REPORT_CONFIG.maxDescriptionLength)
  const screenshotLine = draft.hasScreenshot
    ? buildScreenshotNote(draft.screenshotAction)
    : buildScreenshotNote('none')
  const { diagnostics } = draft
  const lines = [
    '## Description',
    description || '_No details provided._',
    '',
    '## Screenshot',
    screenshotLine,
    '',
    '## Environment',
    `- **Build:** ${diagnostics.buildId}`,
    `- **Area:** ${diagnostics.area}`,
    `- **Skin:** ${diagnostics.skinId}`,
    `- **Display mode:** ${diagnostics.displayMode}`,
    `- **Viewport:** ${diagnostics.viewport}`,
    `- **Reporter:** ${diagnostics.reporter}`,
    `- **Browser:** ${diagnostics.userAgent}`,
  ]
  return lines.join('\n')
}

const buildGitHubIssueUrl = (
  draft: BugReportDraft,
  baseUrl: string = BUG_REPORT_CONFIG.githubIssuesNewUrl,
): string => {
  const title = clampText(draft.title, BUG_REPORT_CONFIG.maxTitleLength)
  let body = formatBugReportBody(draft)
  const encode = (nextBody: string) => {
    const params = new URLSearchParams({
      labels: BUG_REPORT_CONFIG.defaultLabels,
      title,
      body: nextBody,
    })
    return `${baseUrl}?${params.toString()}`
  }
  let url = encode(body)
  while (url.length > BUG_REPORT_CONFIG.maxUrlLength && body.length > 200) {
    body = `${body.slice(0, Math.floor(body.length * 0.75))}\n\n_(Truncated to fit URL length limit)_`
    url = encode(body)
  }
  return url
}

const createScreenshotFilename = (now: Date = new Date()): string => {
  const pad = (value: number) => String(value).padStart(2, '0')
  const stamp = [
    now.getFullYear(),
    pad(now.getMonth() + 1),
    pad(now.getDate()),
    '-',
    pad(now.getHours()),
    pad(now.getMinutes()),
    pad(now.getSeconds()),
  ].join('')
  return `t3-gather-bug-${stamp}.png`
}

const validateScreenshotFile = (file: Pick<File, 'type' | 'size'>): string | null => {
  if (!ALLOWED_IMAGE_MIME_TYPES.has(file.type)) {
    return 'Choose a PNG, JPEG, or WebP screenshot.'
  }
  if (file.size <= 0 || file.size > BUG_REPORT_CONFIG.maxImageBytes) {
    return 'Screenshot must be smaller than 10 MB.'
  }
  return null
}

const summarizeUserAgent = (userAgent: string): string => {
  const trimmed = userAgent.trim()
  if (!trimmed) return 'Unknown'
  return clampText(trimmed, 180)
}

export {
  ALLOWED_IMAGE_MIME_TYPES,
  buildGitHubIssueUrl,
  createScreenshotFilename,
  formatBugReportBody,
  summarizeUserAgent,
  validateScreenshotFile,
}
export type { BugReportDiagnostics, BugReportDraft }
