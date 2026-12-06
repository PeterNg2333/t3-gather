import type { ComponentType } from 'react'

type Uid = string

type HexColor = `#${string}`

type AvatarHairStyle = 'short' | 'long' | 'none'

type Facing = 'up' | 'down' | 'left' | 'right'

type SlotName = 'stage' | 'sidebar' | 'topbar' | 'modal'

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
}

interface PortalSpec {
  id: string
  label: string
}

interface AvatarSpec {
  skin: HexColor
  hair: HexColor
  shirt: HexColor
  pants: HexColor
  hairStyle: AvatarHairStyle
}

interface User {
  uid: Uid
  displayName: string
  avatar: AvatarSpec
}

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

interface Readable<TValue> {
  get(): TValue
  subscribe(listener: (value: TValue) => void): Dispose
}

export type {
  AvatarHairStyle,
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
