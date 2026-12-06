import { createElement } from 'react'
import { defineFeature } from '@/kernel/sdk.ts'
import { createUpdateService } from './update.service.ts'
import { UpdateNotice } from './UpdateNotice.tsx'

const autoUpdatePlugin = defineFeature({
  kind: 'feature',
  id: 'auto-update',
  setup: (ctx) => {
    if (import.meta.env.DEV) return () => {}
    const updates = createUpdateService({
      currentId: import.meta.env.VITE_BUILD_ID,
      readVersion: async () => {
        const response = await fetch('/version.json', {
          cache: 'no-store',
          signal: AbortSignal.timeout(10_000),
        })
        if (!response.ok) throw new Error('Version check unavailable')
        return response.json()
      },
    })
    const check = () => {
      if (document.visibilityState === 'visible') void updates.check()
    }
    ctx.slots.register('topbar', {
      id: 'update',
      order: 100,
      Component: () => createElement(UpdateNotice, updates),
    })
    const timer = window.setInterval(check, 60_000)
    document.addEventListener('visibilitychange', check)
    check()
    return () => {
      updates.dispose()
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  },
})

export default autoUpdatePlugin
