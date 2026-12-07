import { MessageCircle } from 'lucide-react'
import { createElement } from 'react'
import { createStore } from 'zustand/vanilla'
import { defineFeature } from '@/kernel/sdk.ts'
import { totalUnread } from './chat.helper.ts'
import { createChatService } from './chat.service.ts'
import { ChatPanel } from './ChatPanel.tsx'
import { CHAT_CONFIG, CHAT_PLUGIN_ID } from './constants.ts'
import { UnifiedComposer } from './UnifiedComposer.tsx'
import { useSyncExternalStore } from 'react'

const chatPlugin = defineFeature({
  kind: 'feature',
  id: CHAT_PLUGIN_ID,
  setup: (ctx) => {
    const showError = (message: string) => ctx.host.toast(message, { tone: 'error' })
    const chat = createChatService({
      account: ctx.session,
      onSaid: (said) => ctx.events.emit('chat:said', said),
      onError: (error) => showError(`Chat: ${error.message}`),
    })
    const unread = createStore<number>()(() => totalUnread(chat.get()))
    const isOpen = () => ctx.host.getState().sidebar === CHAT_PLUGIN_ID
    const stopUnread = chat.subscribe((state) => unread.setState(totalUnread(state), true))
    const ChatSidebar = () => createElement(ChatPanel, { chat, team: ctx.team })
    const Composer = () => {
      const session = useSyncExternalStore(ctx.session.subscribe, ctx.session.get)
      return session ? createElement(UnifiedComposer, { key: session.me.uid, ctx, chat }) : null
    }
    ctx.slots.register('composer', { id: 'unified-input', order: 0, Component: Composer })

    unread.subscribe((total) => ctx.events.emit('chat:unread-changed', { total }))
    ctx.host.subscribe(() => chat.setVisible(isOpen()))
    ctx.events.on('chat:open-dm', ({ uid }) => {
      chat.openDm(uid)
    })
    ctx.slots.register('sidebar', {
      id: CHAT_PLUGIN_ID,
      order: CHAT_CONFIG.sidebarOrder,
      label: 'Chat',
      icon: MessageCircle,
      badge: {
        get: unread.getState,
        subscribe: (listener) => unread.subscribe((total) => listener(total)),
      },
      Component: ChatSidebar,
    })
    chat.setVisible(isOpen())

    return () => {
      stopUnread()
      chat.dispose()
    }
  },
})

export { chatPlugin }
export default chatPlugin
