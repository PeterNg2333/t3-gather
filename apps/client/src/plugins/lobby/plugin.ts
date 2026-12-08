import { Users, Image, Swords, Sparkles } from 'lucide-react'
import { createElement } from 'react'
import { defineFeature } from '@/kernel/sdk.ts'
import { LOBBY_CONFIG } from './constants.ts'
import { LobbyControls } from './LobbyControls.tsx'
import { LobbyService } from './lobby.service.ts'
import { LobbyStage } from './LobbyStage.tsx'
import { PeoplePanel } from './PeoplePanel.tsx'
import { SceneObjectsPanel } from './SceneObjectsPanel.tsx'
import { ArenaPanel } from './ArenaPanel.tsx'
import { EffectsSettingsPanel } from './EffectsSettingsPanel.tsx'
import { FxBroadcastService } from './fx-broadcast.service.ts'
import { FxCommandService } from './fx-command.service.ts'
import { FxPrefs } from './fx-prefs.service.ts'
import { SkillService } from './skill.service.ts'

const lobbyPlugin = defineFeature({
  kind: 'feature',
  id: LOBBY_CONFIG.pluginId,
  setup: (ctx) => {
    const lobby = new LobbyService(ctx)
    const prefs = new FxPrefs()
    const broadcast = new FxBroadcastService(ctx, lobby, prefs)
    const skills = new SkillService(ctx, lobby, prefs, lobby)
    lobby.useSkills(skills)
    lobby.useReducedFx(() => prefs.get().reduceFlashing)
    const fx = new FxCommandService(ctx, lobby, prefs, skills)
    ctx.slots.register('sidebar', {
      id: 'arena-settings',
      order: 26,
      label: 'Arena',
      icon: Swords,
      Component: () => createElement(ArenaPanel, { lobby, skills }),
    })
    ctx.slots.register('sidebar', {
      id: 'effects-settings',
      order: 27,
      label: 'Effects',
      icon: Sparkles,
      Component: () => createElement(EffectsSettingsPanel, { prefs }),
    })
    ctx.slots.register('stage', {
      id: 'office',
      order: 0,
      Component: () => createElement(LobbyStage, { ctx, lobby }),
    })
    ctx.slots.register('topbar', {
      id: 'office-controls',
      order: 0,
      Component: () => createElement(LobbyControls, { lobby }),
    })
    ctx.slots.register('sidebar', {
      id: LOBBY_CONFIG.peopleId,
      order: 20,
      label: 'People',
      icon: Users,
      Component: () => createElement(PeoplePanel, { ctx, lobby }),
    })
    ctx.slots.register('sidebar', {
      id: 'scene-artwork',
      order: 25,
      label: 'Scene artwork',
      showInDock: false,
      icon: Image,
      Component: () => createElement(SceneObjectsPanel, { ctx, lobby }),
    })
    return () => {
      fx.dispose()
      lobby.useSkills(null)
      skills.dispose()
      broadcast.dispose()
      lobby.dispose()
    }
  },
})

export { lobbyPlugin }
export default lobbyPlugin
