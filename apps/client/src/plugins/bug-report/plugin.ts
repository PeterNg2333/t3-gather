import { createElement } from 'react'
import { Bug } from 'lucide-react'
import { defineFeature } from '@/kernel/sdk.ts'
import { BugReportPanel } from './BugReportPanel.tsx'
import { BUG_REPORT_CONFIG } from './constants.ts'

const bugReportPlugin = defineFeature({
  kind: 'feature',
  id: BUG_REPORT_CONFIG.pluginId,
  setup: (ctx) => {
    ctx.slots.register('sidebar', {
      id: BUG_REPORT_CONFIG.panelId,
      order: BUG_REPORT_CONFIG.order,
      label: BUG_REPORT_CONFIG.label,
      icon: Bug,
      Component: () => createElement(BugReportPanel, { ctx }),
    })
    return () => {}
  },
})

export { bugReportPlugin }
export default bugReportPlugin
