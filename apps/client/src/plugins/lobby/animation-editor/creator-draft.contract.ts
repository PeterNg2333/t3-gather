import type { GridSettings, TimelineFrame } from './sprite-sheet.helper.ts'

export const CREATOR_ACTIONS = ['idle', 'walk', 'run', 'sit', 'typing'] as const
export const CREATOR_FACINGS = ['down', 'up', 'right', 'left'] as const
export const MAX_DRAFT_SOURCES = 8
export const MAX_DRAFT_BYTES = 32 * 1024 * 1024
export const MAX_DRAFT_RGBA_BYTES = 64 * 1024 * 1024

export type CreatorAction = (typeof CREATOR_ACTIONS)[number]
export type CreatorFacing = (typeof CREATOR_FACINGS)[number]
export type CreatorStyle = 'pixel' | 'smooth'

export interface AssignedFrame extends TimelineFrame {
  sourceId: string
}

export interface AssignedExtraFrame {
  sourceId: string
  cellIndex: number
  splitAtMs: number
}

export interface DirectClip {
  frames: AssignedFrame[]
  extra?: AssignedExtraFrame[]
}

export interface MirrorClip {
  mirrorOf: 'left' | 'right'
}

export type CreatorClip = DirectClip | MirrorClip
export type CreatorClips = Partial<
  Record<CreatorAction, Partial<Record<CreatorFacing, CreatorClip>>>
>

export interface DraftSourceRecord {
  id: string
  name: string
  blob: Blob
  grid: GridSettings
  originalBlob?: Blob
  originalName?: string
  backgroundRemoved?: boolean
}

export interface CreatorDraftData {
  schemaVersion: 1
  name: string
  packageId?: string
  promptNotes?: string
  versionId: string
  style: CreatorStyle
  displayHeightTiles?: number
  sources: DraftSourceRecord[]
  clips: CreatorClips
}
