import { Heart, Sparkles } from 'lucide-react'
import { createElement } from 'react'
import { defineFeature } from '@/kernel/sdk.ts'
import { OFFICE_HUB_CONFIG } from './constants.ts'
import { KudosWallPanel } from './KudosWallPanel.tsx'
import { OfficeHubPanel } from './OfficeHubPanel.tsx'
import { OfficeHubService } from './office-hub.service.ts'
import { OfficeTopbar } from './OfficeTopbar.tsx'

const officeHubPlugin = defineFeature({
  kind: 'feature',
  id: OFFICE_HUB_CONFIG.pluginId,
  setup: (ctx) => {
    const service = new OfficeHubService(ctx)

    ctx.slots.register('sidebar', {
      id: OFFICE_HUB_CONFIG.pluginId,
      order: OFFICE_HUB_CONFIG.sidebarOrder,
      label: 'Office Hub',
      icon: Sparkles,
      showInDock: false,
      Component: () => createElement(OfficeHubPanel, { ctx, service }),
    })

    ctx.slots.register('sidebar', {
      id: OFFICE_HUB_CONFIG.kudosSidebarId,
      order: OFFICE_HUB_CONFIG.kudosSidebarOrder,
      label: 'Kudos Wall',
      icon: Heart,
      showInDock: false,
      Component: () => createElement(KudosWallPanel, { ctx, service }),
    })

    ctx.slots.register('topbar', {
      id: OFFICE_HUB_CONFIG.topbarId,
      order: OFFICE_HUB_CONFIG.topbarOrder,
      Component: () => createElement(OfficeTopbar, { ctx, service }),
    })

    return () => {
      service.dispose()
    }
  },
})

export { officeHubPlugin }
export default officeHubPlugin
