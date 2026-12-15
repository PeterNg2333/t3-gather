import type { ComponentType } from 'react'
import type { AVATAR_PATTERNS, DATA_VALUES, PROJECTILE_KINDS } from './constants.ts'
import type { AppearanceRef } from './assets/appearance-package.dto.ts'

type Uid = string

type HexColor = `#${string}`

type AvatarPattern = (typeof AVATAR_PATTERNS)[number]

type Facing = (typeof DATA_VALUES.facings)[number]

type ProjectileKind = (typeof PROJECTILE_KINDS)[number]

type SlotName = 'stage' | 'sidebar' | 'topbar' | 'modal' | 'composer'

type ToastTone = 'info' | 'success' | 'warning' | 'error'

type SlotComponent = ComponentType<Record<string, never>>

type Dispose = () => void

type MountFn<TRuntime = void> = (container: HTMLElement, runtime: TRuntime) => Dispose

interface GridPosition {
  x: number
  y: number
}

interface PositionSample {
  x: number
  y: number
  f: Facing
  m: boolean
  t: number
  action?: string
  mount?: 'horse'
  arena?: { hp: number; maxHp: number }
}

interface PortalSpec {
  id: string
  label: string
}

interface AvatarSpec {
  presetId: string
  assetId?: string
  actionAssetId?: string
  mountAssetId?: string
  customActionImageUrl?: string
  customMountImageUrl?: string
  customImageUrl?: string
  tint?: HexColor
  pattern?: AvatarPattern
}

interface User {
  uid: Uid
  displayName: string
  statusText?: string
  avatar: AvatarSpec
  appearanceRef?: AppearanceRef
  appearanceHeightTiles?: number
}

interface ToastRequest {
  message: string
  tone: ToastTone
  durationMs: number
  source: string
}

type FxKind = 'effect' | 'skill'

type GenerateError =
  | 'NOT_CONFIGURED'
  | 'HELPER_OUTDATED'
  | 'BUSY'
  | 'T3_UNAVAILABLE'
  | 'T3_NEEDS_INPUT'
  | 'T3_INCOMPLETE'
  | 'INVALID_REPLY'
  | 'TIMEOUT'
  | 'CANCELLED'
  | 'LINK_LOST'

type FxPhase = 'generating' | 'retrying' | 'preview' | 'saving' | 'done' | 'error'

interface FxPreview {
  name: string
  flavor: string
  rarity: 'common' | 'rare' | 'epic' | 'legendary'
  adjusted: boolean
  summary: string
}

type LinkReason = 'off' | 'approval' | 'unavailable' | 'ok'

interface KernelEvents {
  'game:launch': { gameId: string; roomId: string }
  'game:exit': { gameId: string }
  'portal:enter': { portalId: string }
  'skin:changed': { skinId: string }
  'chat:open-dm': { uid: Uid }
  'chat:unread-changed': { total: number }
  'chat:said': { uid: Uid; text: string; at: number }
  't3:activity': { active: boolean; at: number }
  't3:link-status': { ready: boolean; reason: LinkReason }
  't3:link-status-request': Record<string, never>
  'generate:request': {
    id: string
    kind: FxKind
    prompt: string
    attempt: 1 | 2
    repairHints?: string[]
  }
  'generate:cancel': { id: string }
  'generate:reply': { id: string; kind: FxKind; payload?: unknown; error?: GenerateError }
  'fx:command': { id: string; kind: FxKind; prompt: string }
  'fx:command-cancel': { id: string }
  'fx:command-status': {
    id: string
    phase: FxPhase
    message?: string
    preview?: FxPreview
    saveSlots?: readonly (string | null)[]
  }
  'fx:effect-save': { id: string; slot: number }
  'fx:command-decision': { id: string; decision: 'save' | 'reroll' | 'discard' }
  'fx:cooldowns': {
    effect: { reason: 'cooldown' | 'daily'; readyInMs: number } | null
    skill: { readyInMs: number } | null
  }
  'fx:cooldowns-request': Record<string, never>
  'assistant:request': { id: string; target: 't3' | 'agent'; text: string }
  'assistant:cancel': { id: string }
  'assistant:result': { id: string; target: 't3' | 'agent'; text?: string; error?: string }
  'ui:toast': ToastRequest
  'office:open-hub': { tab?: 'vote' | 'roulette' | 'sign' | 'bell' }
  'office:open-kudos': { toUid?: Uid }
  'office:open-bell': { fromMap?: boolean }
  'office:bell-rung': { id: string; ringerUid: Uid; message: string; rungAt: number }
  'office:kudos-received': {
    id: string
    fromUid: Uid
    toUid: Uid
    badge: string
    message: string
  }
  'office:foot-vote-update': {
    pollId: string
    countA: number
    countB: number
    votersA: readonly Uid[]
    votersB: readonly Uid[]
  }
}

interface Readable<TValue> {
  get(): TValue
  subscribe(listener: (value: TValue) => void): Dispose
}

export type {
  AvatarPattern,
  AvatarSpec,
  Dispose,
  Facing,
  FxKind,
  FxPhase,
  FxPreview,
  GenerateError,
  GridPosition,
  HexColor,
  KernelEvents,
  LinkReason,
  MountFn,
  PortalSpec,
  PositionSample,
  ProjectileKind,
  Readable,
  SlotComponent,
  SlotName,
  ToastRequest,
  ToastTone,
  Uid,
  User,
}
