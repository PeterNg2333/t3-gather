import type { ComponentType } from 'react'

type Uid = string

type HexColor = `#${string}`

type Facing = 'up' | 'down' | 'left' | 'right'

interface GridPosition {
  x: number
  y: number
}

/** Compact RTDB keys: f = facing, m = moving, t = sender time in ms. */
interface PositionSample {
  x: number
  y: number
  f: Facing
  m: boolean
  t: number
}

interface AvatarSpec {
  skin: HexColor
  hair: HexColor
  shirt: HexColor
  pants: HexColor
  hairStyle: 'short' | 'long' | 'none'
}

interface User {
  uid: Uid
  displayName: string
  avatar: AvatarSpec
}

type SlotName = 'stage' | 'sidebar' | 'topbar' | 'modal'

type ToastTone = 'info' | 'success' | 'warning' | 'error'

interface ToastRequest {
  message: string
  tone: ToastTone
  durationMs: number
  source: string
}

interface KernelEvents {
  'game:launch': { gameId: string; roomId: string }
  'game:exit': { gameId: string }
  'portal:enter': { portalId: string }
  'skin:changed': { skinId: string }
  'chat:open-dm': { uid: Uid }
  'chat:unread-changed': { total: number }
  'ui:toast': ToastRequest
}

interface PortalSpec {
  id: string
  label: string
}

type SlotComponent = ComponentType<Record<string, never>>

type Dispose = () => void

type MountFn<R = void> = (container: HTMLElement, runtime: R) => Dispose

interface Readable<T> {
  get(): T
  subscribe(listener: (value: T) => void): () => void
}

export type {
  AvatarSpec,
  Dispose,
  Facing,
  GridPosition,
  HexColor,
  KernelEvents,
  MountFn,
  PortalSpec,
  PositionSample,
  Readable,
  SlotComponent,
  SlotName,
  ToastRequest,
  ToastTone,
  Uid,
  User,
}
