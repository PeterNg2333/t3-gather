import { Bot, Link } from 'lucide-react'
import { createElement } from 'react'
import { defineFeature } from '@/kernel/sdk.ts'
import { SHARED_AGENT_CONFIG, T3_LINK_CONFIG } from './constants.ts'
import { T3LinkService } from './t3-link.service.ts'
import { T3LinkPanel } from './T3LinkPanel.tsx'
import { QuestionService } from './question.service.ts'
import { GenerationService } from './generation.service.ts'
import { SharedAgentService } from './shared-agent.service.ts'
import { SharedAgentPanel } from './SharedAgentPanel.tsx'
import { linkReason } from './activity.helper.ts'

const t3LinkPlugin = defineFeature({
  kind: 'feature',
  id: T3_LINK_CONFIG.pluginId,
  setup: (ctx) => {
    const link = new T3LinkService({
      session: ctx.session,
      emit: (activity) => ctx.events.emit('t3:activity', activity),
    })
    const questions = new QuestionService(ctx)
    const generation = new GenerationService(ctx)
    const sharedAgent = new SharedAgentService({ session: ctx.session })
    const publishStatus = (): void => {
      const reason = linkReason(link.get().status)
      ctx.events.emit('t3:link-status', { ready: reason === 'ok', reason })
    }
    const stopStatus = link.subscribe(publishStatus)
    const stopRequest = ctx.events.on('t3:link-status-request', () => {
      publishStatus()
      link.refresh()
    })
    const applyInviteHash = (): void => {
      if (typeof window === 'undefined') return
      const hash = window.location.hash
      const isInvite = hash.startsWith(SHARED_AGENT_CONFIG.hashPrefix)
      const isAuth = hash.startsWith(SHARED_AGENT_CONFIG.authHashPrefix)
      if (!isInvite && !isAuth) return
      if (isInvite) sharedAgent.setInviteInput(hash)
      if (isAuth) sharedAgent.setBridgeAuthHash(hash)
      if (ctx.host.getState().sidebar !== T3_LINK_CONFIG.sharedAgentSlotId) {
        ctx.host.toggleSidebar(T3_LINK_CONFIG.sharedAgentSlotId)
      }
    }
    if (typeof window !== 'undefined') window.addEventListener('hashchange', applyInviteHash)
    ctx.slots.register('sidebar', {
      id: T3_LINK_CONFIG.pluginId,
      order: 30,
      label: 'Link to T3',
      icon: Link,
      Component: () => createElement(T3LinkPanel, { link }),
    })
    ctx.slots.register('sidebar', {
      id: T3_LINK_CONFIG.sharedAgentSlotId,
      order: 35,
      label: 'Shared Agent',
      icon: Bot,
      Component: () => createElement(SharedAgentPanel, { service: sharedAgent, team: ctx.team }),
    })
    applyInviteHash()
    return () => {
      if (typeof window !== 'undefined') window.removeEventListener('hashchange', applyInviteHash)
      stopStatus()
      stopRequest()
      questions.dispose()
      generation.dispose()
      sharedAgent.dispose()
      link.dispose()
    }
  },
})

export default t3LinkPlugin
