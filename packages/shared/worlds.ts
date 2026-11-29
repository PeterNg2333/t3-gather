import { z } from 'zod'

const forbiddenCssPattern = /@import|url\s*\(|expression\s*\(|javascript\s*:|behavior\s*:/i

const validateWorldCss = (css: string): boolean => !forbiddenCssPattern.test(css)

const worldCssSchema = z
  .string()
  .max(8192)
  .refine(validateWorldCss, 'Custom CSS cannot use @import, url(), expression(), or javascript:.')

const rectSchema = z.object({
  x: z.number(),
  y: z.number(),
  w: z.number().positive(),
  h: z.number().positive(),
})

const facilityKindSchema = z.enum(['comms', 'games', 'vault', 'portal', 'pond'])

const facilitySchema = z.object({
  id: z.string().min(1),
  kind: facilityKindSchema,
  x: z.number(),
  y: z.number(),
  w: z.number().positive(),
  h: z.number().positive(),
  visual: z.string().min(1),
  spriteUrl: z.string().optional(),
  tooltip: z.string().min(1),
  targetRoomId: z.string().optional(),
  gameId: z.string().optional(),
})

const ammoEffectSchema = z.enum(['spark', 'char', 'knockback'])

const ammoTypeSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  icon: z.string().min(1),
  color: z.string().min(1),
  beamStyle: z.enum(['zap', 'fire', 'water']),
  effect: ammoEffectSchema,
  shakeIntensity: z.number().min(0).max(16).default(0),
  hitBubble: z.string().min(1),
  extinguishBubble: z.string().optional(),
})

const avatarPresetSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  primary: z.string(),
  secondary: z.string(),
  accent: z.string(),
  visor: z.string().optional(),
  spriteUrl: z.string().optional(),
  charredSpriteUrl: z.string().optional(),
})

const peerStatusSchema = z.enum(['online', 'coding', 'building', 'break', 'dnd'])

const npcPresetSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  avatarId: z.string().min(1),
  roomId: z.string().min(1),
  x: z.number(),
  y: z.number(),
  status: peerStatusSchema,
  note: z.string(),
  idleLines: z.array(z.string()).default([]),
})

const roomSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  width: z.number().positive(),
  height: z.number().positive(),
  walkable: z.object({
    minX: z.number(),
    maxX: z.number(),
    minY: z.number(),
    maxY: z.number(),
  }),
  spawn: z.object({
    x: z.number(),
    y: z.number(),
  }),
  obstacles: z.array(rectSchema).default([]),
  facilities: z.array(facilitySchema),
  backdropPreset: z.string().min(1),
  backgroundImage: z.string().optional(),
})

const hudLayoutSchema = z.object({
  dockStyle: z.enum(['glossy-bar', 'pixel-box', 'rpg-hd', 'minimal']),
  dockPosition: z.enum(['bottom', 'top']).default('bottom'),
  ammoBarPosition: z.enum(['above-dock', 'top-left']).default('above-dock'),
  badgeStyle: z.enum(['pill', 'pixel-tag']).default('pill'),
})

const themeTokensSchema = z.object({
  background: z.string(),
  stageBg: z.string(),
  surface: z.string(),
  surfaceAlt: z.string(),
  foreground: z.string(),
  muted: z.string(),
  border: z.string(),
  primary: z.string(),
  accent: z.string(),
  danger: z.string(),
  dockBg: z.string(),
  dockBorder: z.string(),
  inputBg: z.string(),
  inputText: z.string(),
  radius: z.string(),
  fontFamily: z.string(),
})

const worldManifestSchema = z.object({
  version: z.literal(1),
  id: z.string().regex(/^[a-z0-9-]{1,48}$/),
  name: z.string().min(1).max(60),
  subtitle: z.string().max(120).default(''),
  appearance: z.enum(['dark', 'light']),
  renderMode: z.enum(['cel', 'pixel', 'hd2d']),
  theme: themeTokensSchema,
  hud: hudLayoutSchema,
  rooms: z.array(roomSchema).min(1),
  avatars: z.array(avatarPresetSchema).min(1),
  ammoTypes: z.array(ammoTypeSchema).min(1),
  npcs: z.array(npcPresetSchema).default([]),
  css: worldCssSchema.default(''),
})

type WorldManifest = z.infer<typeof worldManifestSchema>
type WorldRoom = z.infer<typeof roomSchema>
type WorldFacility = z.infer<typeof facilitySchema>
type AmmoType = z.infer<typeof ammoTypeSchema>
type AvatarPreset = z.infer<typeof avatarPresetSchema>
type NpcPreset = z.infer<typeof npcPresetSchema>
type PeerStatus = z.infer<typeof peerStatusSchema>
type HudLayout = z.infer<typeof hudLayoutSchema>
type ThemeTokens = z.infer<typeof themeTokensSchema>
type Rect = z.infer<typeof rectSchema>
type FacilityKind = z.infer<typeof facilityKindSchema>
type AmmoEffect = z.infer<typeof ammoEffectSchema>

const parseWorldManifest = (input: unknown): WorldManifest => worldManifestSchema.parse(input)

export {
  ammoEffectSchema,
  ammoTypeSchema,
  avatarPresetSchema,
  facilityKindSchema,
  facilitySchema,
  hudLayoutSchema,
  npcPresetSchema,
  parseWorldManifest,
  peerStatusSchema,
  rectSchema,
  roomSchema,
  themeTokensSchema,
  validateWorldCss,
  worldCssSchema,
  worldManifestSchema,
}

export type {
  AmmoEffect,
  AmmoType,
  AvatarPreset,
  FacilityKind,
  HudLayout,
  NpcPreset,
  PeerStatus,
  Rect,
  ThemeTokens,
  WorldFacility,
  WorldManifest,
  WorldRoom,
}
