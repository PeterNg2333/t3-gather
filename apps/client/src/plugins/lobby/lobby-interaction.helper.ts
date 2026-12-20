import { createElement } from 'react'
import type { LobbyEntity, MapObject, ProjectileLaunch } from '@/engine/types.ts'
import type { GridPosition, KernelContext, ProjectileKind, SessionPort } from '@/kernel/sdk.ts'
import { PROJECTILE_RULES } from '@/shared/constants.ts'
import { ARENA } from '@/shared/lobby/arena/arena.helper.ts'
import type { ArenaCombat, ArenaState } from '@/plugins/lobby/arena/arena-combat.service.ts'
import { CardHallDialog } from './CardHallDialog.tsx'
import { LOBBY_CONFIG } from './constants.ts'
import type { LobbyEntities } from './lobby-entities.service.ts'
import type { LobbyNavigation } from './navigation.service.ts'
import type { LobbyRenderer } from './types.ts'

interface InteractionContext {
  ctx: KernelContext
  session: SessionPort
  entities: LobbyEntities
  navigation: LobbyNavigation | null
  renderer: LobbyRenderer | null
  setLabel: (label: string) => void
  setPose: (action: string | undefined, until: number) => void
}

const openGameInteraction = (
  ctx: KernelContext,
  action: { label: string; gameId: string; gameIds?: readonly string[] },
): void => {
  if (action.gameIds && action.gameIds.length > 0) {
    const gameIds = action.gameIds
    ctx.host.openModal({
      id: action.gameId,
      title: action.label,
      Component: () => createElement(CardHallDialog, { ctx, gameIds }),
    })
    return
  }
  const game = ctx.host.getState().games[action.gameId]
  if (game) ctx.host.launchGame(game.id, game.defaultRoomId)
}

const runObjectInteraction = (object: MapObject, state: InteractionContext): void => {
  const action = object.interaction
  if (!action) return
  state.navigation?.setMount(undefined)
  state.setLabel(action.label)
  if (action.kind === 'game') {
    state.setPose(undefined, 0)
    openGameInteraction(state.ctx, action)
    return
  }
  if (action.kind === 'warp') {
    state.setPose(undefined, 0)
    if (state.navigation?.teleport(action.to, action.facing ?? 'down')) {
      const now = state.session.presence.now()
      state.entities.bubbles.set(state.session.me.uid, {
        text: `✨ ${action.label}`,
        until: now + LOBBY_CONFIG.bubbleMs,
      })
    }
    return
  }
  const now = state.session.presence.now()
  state.setPose(
    action.action ?? (action.kind === 'seat' ? 'seated' : undefined),
    action.durationMs ? now + action.durationMs : Infinity,
  )
  if (action.facing || action.kind === 'seat') state.navigation?.face(action.facing ?? 'down')
  if (action.kind === 'seat') {
    state.entities.bubbles.set(state.session.me.uid, {
      text: `Seated · ${action.label}`,
      until: now + LOBBY_CONFIG.bubbleMs,
    })
    return
  }
  state.entities.bubbles.set(state.session.me.uid, {
    text: action.text,
    until: now + LOBBY_CONFIG.bubbleMs,
  })
  if (action.reaction) state.renderer?.reaction(state.session.me.uid, action.reaction)
}

const enterLobbyPortal = (ctx: KernelContext, portalId: string | null): void => {
  if (portalId === 'scene-artwork') {
    ctx.host.toggleSidebar('scene-artwork')
    return
  }
  const game = portalId ? ctx.host.getState().games[portalId] : null
  if (!game) return
  ctx.events.emit('portal:enter', { portalId: game.id })
  ctx.host.launchGame(game.id, game.defaultRoomId)
}

const toastSkillResult = (
  ctx: KernelContext,
  result: 'cast' | 'none' | 'cooldown' | 'closed',
): void => {
  if (result === 'none')
    ctx.host.toast('You have no saved skill yet. Type /skill and a description in the chat box.')
  if (result === 'cooldown') ctx.host.toast('Your skill is still cooling down.')
}

interface HitContext {
  paused: boolean
  session: SessionPort | null
  arena: ArenaState
  knockedOut: boolean
  entity: (uid: string | undefined) => LobbyEntity | undefined
  combat: ArenaCombat
  navigation: LobbyNavigation | null
  renderer: LobbyRenderer | null
  updateHit: (patch: { arena?: ArenaState; kind: ProjectileKind }) => void
}

const applyProjectileHit = (
  uid: string,
  kind: ProjectileKind,
  direction: GridPosition | undefined,
  launch: ProjectileLaunch | undefined,
  state: HitContext,
): void => {
  const self = uid === state.session?.me.uid
  const lands = state.combat.projectileLands({
    self,
    uid,
    targetInside: self ? state.arena.active : Boolean(state.entity(uid)?.arena),
    knockedOut: state.knockedOut,
    attackerArena: state.entity(launch?.ownerId)?.arena,
    launch,
  })
  if (state.paused || !lands) return
  if (!state.session || !self) {
    if (state.entity(uid)?.arena?.hp !== 0) state.renderer?.reaction(uid, kind)
    return
  }
  const now = state.session.presence.now()
  const nextArena = state.arena.active
    ? state.combat.hurt(state.arena, ARENA.damage, now)
    : undefined
  if (nextArena?.hp !== 0) {
    state.renderer?.reaction(uid, kind)
    if (kind === 'water' && direction) state.navigation?.knockback(direction)
    if (kind === 'snow') state.combat.freeze(now, PROJECTILE_RULES.frozenMs)
  }
  state.updateHit({ arena: nextArena, kind })
}

export { applyProjectileHit, enterLobbyPortal, runObjectInteraction, toastSkillResult }
