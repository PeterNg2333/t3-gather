const BUG_REPORT_CONFIG = {
  pluginId: 'bug-report',
  panelId: 'bug-report',
  label: 'Report bug',
  order: 95,
  githubIssuesNewUrl: 'https://github.com/PeterNg2333/t3-gather/issues/new',
  defaultLabels: 'bug',
  maxTitleLength: 120,
  maxDescriptionLength: 4000,
  maxUrlLength: 6000,
  maxImageBytes: 10 * 1024 * 1024,
  maxCaptureWidth: 1600,
} as const

export { BUG_REPORT_CONFIG }
