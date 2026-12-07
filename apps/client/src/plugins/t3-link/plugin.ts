import { Link } from 'lucide-react'
import { createElement } from 'react'
import { defineFeature } from '@/kernel/sdk.ts'
import { T3_LINK_CONFIG } from './constants.ts'
import { T3LinkService } from './t3-link.service.ts'
import { T3LinkPanel } from './T3LinkPanel.tsx'
import { QuestionService } from './question.service.ts'

const t3LinkPlugin = defineFeature({
  kind: 'feature',
  id: T3_LINK_CONFIG.pluginId,
  setup: (ctx) => {
    const link = new T3LinkService({
      session: ctx.session,
      emit: (activity) => ctx.events.emit('t3:activity', activity),
    })
    const questions = new QuestionService(ctx)
    ctx.slots.register('sidebar', {
      id: T3_LINK_CONFIG.pluginId,
      order: 30,
      label: 'Link to T3',
      icon: Link,
      Component: () => createElement(T3LinkPanel, { link }),
    })
    return () => {
      questions.dispose()
      link.dispose()
    }
  },
})

export default t3LinkPlugin
