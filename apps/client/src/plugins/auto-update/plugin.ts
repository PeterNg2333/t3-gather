import { createElement } from 'react'
import { Flag } from 'lucide-react'
import { createStore } from 'zustand/vanilla'
import { defineFeature } from '@/kernel/sdk.ts'
import { UPDATE_LOG } from './update-log.catalog.ts'
import { createUpdateLogService } from './update-log.service.ts'
import { UpdateLog } from './UpdateLog.tsx'
import { createUpdateService } from './update.service.ts'
import { UpdateNotice } from './UpdateNotice.tsx'

const autoUpdatePlugin = defineFeature({
  kind: 'feature',
  id: 'auto-update',
  setup: (ctx) => {
    const notes = createUpdateLogService({
      getItem: (key) => window.localStorage.getItem(key),
      setItem: (key, value) => window.localStorage.setItem(key, value),
    })
    const unread = createStore<number>()(() => 0)
    const presented = new Set<string>()
    const release = UPDATE_LOG[0]
    const markRead = () => {
      const uid = ctx.session.get()?.me.uid
      if (uid) notes.markRead(uid, release.id)
      unread.setState(0, true)
      if (ctx.host.getState().modal?.id === 'update-log') ctx.host.closeModal()
      if (ctx.host.getState().sidebar === 'update-log') ctx.host.toggleSidebar('update-log')
    }
    const Log = () => createElement(UpdateLog, { onRead: markRead })
    ctx.slots.register('sidebar', {
      id: 'update-log',
      order: 90,
      label: 'Update log',
      icon: Flag,
      badge: { get: unread.getState, subscribe: (listener) => unread.subscribe(listener) },
      Component: Log,
    })
    const showUnread = () => {
      const uid = ctx.session.get()?.me.uid
      const isUnread = Boolean(uid && notes.isUnread(uid, release.id))
      unread.setState(isUnread ? 1 : 0, true)
      if (!uid || !isUnread || presented.has(uid) || ctx.host.getState().modal) return
      presented.add(uid)
      ctx.host.openModal({ id: 'update-log', title: 'Update log', Component: Log })
    }
    const stopSession = ctx.session.subscribe(showUnread)
    const stopHost = ctx.host.subscribe(showUnread)
    showUnread()
    if (import.meta.env.DEV)
      return () => {
        stopSession()
        stopHost()
      }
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
      stopSession()
      stopHost()
      updates.dispose()
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  },
})

export default autoUpdatePlugin
