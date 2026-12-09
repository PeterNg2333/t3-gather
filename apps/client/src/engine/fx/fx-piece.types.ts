import type Phaser from 'phaser'
import type { FxBudget } from './fx-timeline.helper.ts'
import type { FxLayer, FxPicture } from '@/shared/lobby/fx/fx.types.ts'

const REDUCED_ALPHA_CAP = 0.6

interface PieceContext {
  scene: Phaser.Scene
  layer: FxLayer
  pictures: readonly FxPicture[]
  budget: FxBudget
  artScale: number
  tileSize: number
  factor: number
  reduced: boolean
  tint: number
  anchor: { x: number; y: number }
  toward: { x: number; y: number } | null
  depth: number
  track<TObject extends Phaser.GameObjects.GameObject>(object: TObject): TObject
  later(delayMs: number, run: () => void): void
  trackTween(tween: Phaser.Tweens.Tween): Phaser.Tweens.Tween
}

type PieceDrawer = (context: PieceContext) => void

const blendOf = (layer: FxLayer): string => (layer.blend === 'add' ? 'ADD' : 'NORMAL')

const alphaCap = (context: PieceContext, alpha: number): number =>
  context.reduced ? Math.min(alpha, REDUCED_ALPHA_CAP) : alpha

export { alphaCap, blendOf }
export type { PieceContext, PieceDrawer }
