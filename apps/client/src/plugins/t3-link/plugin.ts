import { Link } from 'lucide-react'
import { createElement } from 'react'
import { defineFeature } from '@/kernel/sdk.ts'
import { T3_LINK_CONFIG } from './constants.ts'
import { T3LinkService } from './t3-link.service.ts'
import { T3LinkPanel } from './T3LinkPanel.tsx'
import { QuestionService } from './question.service.ts'
import { GenerationService } from './generation.service.ts'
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
    const publishStatus = (): void => {
      const reason = linkReason(link.get().status)
      ctx.events.emit('t3:link-status', { ready: reason === 'ok', reason })
    }
    const stopStatus = link.subscribe(publishStatus)
    const stopRequest = ctx.events.on('t3:link-status-request', () => {
      publishStatus()
      link.refresh()
    })
    ctx.slots.register('sidebar', {
      id: T3_LINK_CONFIG.pluginId,
      order: 30,
      label: 'Link to T3',
      icon: Link,
      Component: () => createElement(T3LinkPanel, { link }),
    })
    return () => {
      stopStatus()
      stopRequest()
      questions.dispose()
      generation.dispose()
      link.dispose()
    }
  },
})

export default t3LinkPlugin
