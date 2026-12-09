import type { HexColor } from '@/shared/types.ts'

interface AvatarArt {
  url: string
  frame: { width: number; height: number; index: number } | null
  flipX: boolean
  pixel: boolean
  tint: HexColor | null
}

export type { AvatarArt }
