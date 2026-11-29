import { z } from 'zod'
import { ammoEffectSchema, peerStatusSchema } from './worlds.ts'

const directionSchema = z.enum(['down', 'up', 'left', 'right'])

const lobbyPresenceSchema = z.object({
  id: z.string().regex(/^[a-f0-9]{32}$/),
  name: z.string().trim().min(1).max(32),
  worldId: z.string().regex(/^[a-z0-9-]{1,48}$/),
  roomId: z.string().min(1).max(48),
  avatarId: z.string().min(1).max(48),
  status: peerStatusSchema,
  note: z.string().max(120).default(''),
  x: z.number(),
  y: z.number(),
  facing: directionSchema.default('down'),
  charredUntil: z.number().nonnegative().default(0),
  updatedAt: z.number().nonnegative(),
})

const chatEventSchema = z.object({
  id: z.string().min(1),
  type: z.literal('chat'),
  player: z.string().regex(/^[a-f0-9]{32}$/),
  senderName: z.string().trim().min(1).max(32),
  worldId: z.string().regex(/^[a-z0-9-]{1,48}$/),
  roomId: z.string().min(1).max(48),
  text: z.string().trim().min(1).max(500),
  broadcast: z.boolean().default(false),
  toPeerId: z.string().min(1).max(64).optional(),
  createdAt: z.number().nonnegative(),
})

const shootEventSchema = z.object({
  id: z.string().min(1),
  type: z.literal('shoot'),
  player: z.string().regex(/^[a-f0-9]{32}$/),
  senderName: z.string().trim().min(1).max(32),
  worldId: z.string().regex(/^[a-z0-9-]{1,48}$/),
  roomId: z.string().min(1).max(48),
  ammoId: z.string().min(1).max(48),
  effect: ammoEffectSchema,
  startX: z.number(),
  startY: z.number(),
  tx: z.number(),
  ty: z.number(),
  targetId: z.string().min(1).max(64).optional(),
  createdAt: z.number().nonnegative(),
})

const lobbyEventSchema = z.discriminatedUnion('type', [chatEventSchema, shootEventSchema])

const presenceActionSchema = z.object({
  type: z.literal('presence'),
  player: z.string().regex(/^[a-f0-9]{32}$/),
  name: z.string().trim().min(1).max(32),
  worldId: z.string().regex(/^[a-z0-9-]{1,48}$/),
  roomId: z.string().min(1).max(48),
  avatarId: z.string().min(1).max(48),
  status: peerStatusSchema,
  note: z.string().max(120).optional().default(''),
  x: z.number(),
  y: z.number(),
  facing: directionSchema.optional().default('down'),
  charredUntil: z.number().nonnegative().optional().default(0),
})

const chatActionSchema = z.object({
  type: z.literal('chat'),
  player: z.string().regex(/^[a-f0-9]{32}$/),
  senderName: z.string().trim().min(1).max(32),
  worldId: z.string().regex(/^[a-z0-9-]{1,48}$/),
  roomId: z.string().min(1).max(48),
  text: z.string().trim().min(1).max(500),
  broadcast: z.boolean().optional().default(false),
  toPeerId: z.string().min(1).max(64).optional(),
})

const shootActionSchema = z.object({
  type: z.literal('shoot'),
  player: z.string().regex(/^[a-f0-9]{32}$/),
  senderName: z.string().trim().min(1).max(32),
  worldId: z.string().regex(/^[a-z0-9-]{1,48}$/),
  roomId: z.string().min(1).max(48),
  ammoId: z.string().min(1).max(48),
  effect: ammoEffectSchema,
  startX: z.number(),
  startY: z.number(),
  tx: z.number(),
  ty: z.number(),
  targetId: z.string().min(1).max(64).optional(),
})

const lobbyActionSchema = z.discriminatedUnion('type', [
  presenceActionSchema,
  chatActionSchema,
  shootActionSchema,
])

const lobbySnapshotSchema = z.object({
  peers: z.array(lobbyPresenceSchema),
  events: z.array(lobbyEventSchema),
  serverTime: z.number().nonnegative(),
})

type Direction = z.infer<typeof directionSchema>
type LobbyPresence = z.infer<typeof lobbyPresenceSchema>
type LobbyEvent = z.infer<typeof lobbyEventSchema>
type LobbyAction = z.infer<typeof lobbyActionSchema>
type LobbySnapshot = z.infer<typeof lobbySnapshotSchema>

export {
  directionSchema,
  lobbyActionSchema,
  lobbyEventSchema,
  lobbyPresenceSchema,
  lobbySnapshotSchema,
}

export type {
  Direction,
  LobbyAction,
  LobbyEvent,
  LobbyPresence,
  LobbySnapshot,
}
