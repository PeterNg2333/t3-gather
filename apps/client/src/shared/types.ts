import type { ComponentType } from 'react' // type-only (D1)

type Uid = string

/** A `#rrggbb` colour. Checked at runtime with `isHexColor()`. */
type HexColor = `#${string}`

type Facing = 'up' | 'down' | 'left' | 'right'

interface GridPosition {
  x: number
  y: number
}

/** One movement sample. Uses the same compact keys as RTDB `/pos/{uid}` (ARCHITECTURE.md §6). */
interface PositionSample {
  /** Tile x. */
  x: number
  /** Tile y. */
  y: number
  /** Facing. */
  f: Facing
  /** Moving. */
  m: boolean
  /** Sender clock in ms (server-offset corrected in Milestone 2a). */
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
  /** Plain text, at most 200 characters (longer text is cut with "…"). */
  message: string
  tone: ToastTone
  /** 1,000–10,000 ms; default 4,000. */
  durationMs: number
  /** Plugin or game ID. Filled in by the kernel, never by the caller. */
  source: string
}

/** Every cross-plugin event and its payload (closed list, D4). */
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

/** Removes everything a mount created. Must be safe to call more than once. */
type Dispose = () => void

/** The framework-neutral surface contract shared by the lobby and mini games (D16). */
type MountFn<R = void> = (container: HTMLElement, runtime: R) => Dispose

/** A value that changes over time and can be read without React. */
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
