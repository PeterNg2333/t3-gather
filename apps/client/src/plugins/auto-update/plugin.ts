import { createElement } from 'react'
import { Flag } from 'lucide-react'
import { createStore } from 'zustand/vanilla'
import { defineFeature } from '@/kernel/sdk.ts'
import type { DataPort, Dispose } from '@/kernel/sdk.ts'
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
    let activeUid: string | null = null
    let activeData: DataPort | null = null
    let ready = false
    let stopNotes: Dispose | undefined
    const markRead = async () => {
      const session = ctx.session.get()
      if (!session) return
      await notes.saveRead(session.data, session.me.uid, release.id, release.revision)
      if (ctx.session.get()?.me.uid !== session.me.uid) return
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
      if (!ready || uid !== activeUid) return
      const isUnread = Boolean(uid && notes.isUnread(uid, release.id, release.revision))
      unread.setState(isUnread ? 1 : 0, true)
      if (!uid || !isUnread || presented.has(uid) || ctx.host.getState().modal) return
      presented.add(uid)
      ctx.host.openModal({ id: 'update-log', title: 'Update log', Component: Log })
      notes.markRead(uid, release.id, release.revision)
      unread.setState(0, true)
      const session = ctx.session.get()
      if (session?.me.uid === uid)
        void notes
          .saveRead(session.data, uid, release.id, release.revision)
          .catch((error) => console.warn('Update receipt sync failed', error))
    }
    const connectNotes = () => {
      const session = ctx.session.get()
      if (session?.me.uid === activeUid && session?.data === activeData) return
      stopNotes?.()
      activeUid = session?.me.uid ?? null
      activeData = session?.data ?? null
      ready = false
      unread.setState(0, true)
      if (!session) return
      const uid = session.me.uid
      stopNotes = notes.watch(
        session.data,
        uid,
        () => {
          if (activeUid !== uid) return
          ready = true
          showUnread()
        },
        () => {
          if (activeUid !== uid) return
          ready = true
          showUnread()
        },
      )
    }
    const stopSession = ctx.session.subscribe(connectNotes)
    const stopHost = ctx.host.subscribe(showUnread)
    connectNotes()
    if (import.meta.env.DEV)
      return () => {
        stopSession()
        stopHost()
        stopNotes?.()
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
      stopNotes?.()
      updates.dispose()
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  },
})

export default autoUpdatePlugin
