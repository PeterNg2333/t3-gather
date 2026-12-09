import type Phaser from 'phaser'
import { LOBBY_LAYOUT } from './lobby-layout.helper.ts'

const EFFECT_GLYPHS: Readonly<Record<string, string>> = {
  interact: '♥',
  celebrate: '✦',
  waving: '✦',
}

const playActionEffect = (
  scene: Phaser.Scene,
  effects: Set<Phaser.GameObjects.Text>,
  action: string | undefined,
  at: { x: number; y: number; rise: number },
): void => {
  const glyph = action ? EFFECT_GLYPHS[action] : undefined
  if (!glyph) return
  const effect = scene.add
    .text(at.x, at.y, glyph, { fontSize: '22px', color: '#ff91ad' })
    .setOrigin(0.5)
    .setDepth(LOBBY_LAYOUT.depth.bubbles)
  effects.add(effect)
  scene.tweens.add({
    targets: effect,
    y: effect.y - at.rise,
    alpha: 0,
    duration: 1000,
    onComplete: () => {
      effect.destroy()
      effects.delete(effect)
    },
  })
}

export { playActionEffect }
