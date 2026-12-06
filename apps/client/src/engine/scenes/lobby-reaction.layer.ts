import type Phaser from 'phaser'
import type { ProjectileKind } from '@/shared/types.ts'
import { destroyAll, ensureSparkTexture, retireLater } from './lobby-art.helper.ts'
import { artScale, LOBBY_LAYOUT } from './lobby-layout.helper.ts'

const REACTION_CONFIG = {
  fire: { durationMs: 650, tint: 0xd9a48c },
  water: { durationMs: 2000, tint: 0x7fb4ff },
  snow: { durationMs: 1000, tint: 0xc9ecff },
  flash: { tint: 0xffe4b5, stepMs: 80, steps: 4 },
  hop: { heightPx: 7, durationMs: 140 },
  droplets: { color: 0x5aa7ff, frequencyMs: 70, lifespanMs: 450, gravityY: 320 },
  sparkles: { color: 0xf0fbff, count: 10, lifespanMs: 520 },
  avatarHeightPx: 48,
} as const

interface ReactionStyle {
  lift: number
  tint: number
  fill: boolean
}

interface ReactionState {
  kind: ProjectileKind
  startedAt: number
  until: number
  lift: number
  emitter: Phaser.GameObjects.Particles.ParticleEmitter | null
}

class LobbyReactionLayer {
  private readonly scene: Phaser.Scene
  private readonly tileSize: number
  private readonly states = new Map<string, ReactionState>()
  private readonly retired = new Set<Phaser.GameObjects.GameObject>()

  constructor(scene: Phaser.Scene, tileSize: number) {
    this.scene = scene
    this.tileSize = tileSize
  }

  play(entityId: string, kind: ProjectileKind, sprite: Phaser.GameObjects.Sprite | null): void {
    this.stop(entityId)
    const now = this.scene.time.now
    const scale = artScale(this.tileSize)
    const state: ReactionState = {
      kind,
      startedAt: now,
      until: now + REACTION_CONFIG[kind].durationMs,
      lift: 0,
      emitter: null,
    }
    this.states.set(entityId, state)

    if (kind === 'fire') {
      this.scene.tweens.add({
        targets: state,
        lift: -REACTION_CONFIG.hop.heightPx * scale,
        duration: REACTION_CONFIG.hop.durationMs,
        ease: 'Quad.easeOut',
        yoyo: true,
      })
      return
    }

    if (sprite === null) {
      return
    }

    const headY = -REACTION_CONFIG.avatarHeightPx * scale
    const sparkKey = ensureSparkTexture(this.scene)
    const emitter =
      kind === 'water'
        ? this.scene.add.particles(0, 0, sparkKey, {
            x: { min: -9 * scale, max: 9 * scale },
            y: { min: headY, max: headY * 0.6 },
            speedY: { min: 10, max: 40 },
            gravityY: REACTION_CONFIG.droplets.gravityY,
            lifespan: REACTION_CONFIG.droplets.lifespanMs,
            frequency: REACTION_CONFIG.droplets.frequencyMs,
            scale: { start: 0.8 * scale, end: 0.3 * scale },
            alpha: { start: 0.95, end: 0 },
            tint: REACTION_CONFIG.droplets.color,
          })
        : this.scene.add.particles(0, 0, sparkKey, {
            speed: { min: 15, max: 45 },
            lifespan: REACTION_CONFIG.sparkles.lifespanMs,
            scale: { start: 0.9 * scale, end: 0 },
            tint: REACTION_CONFIG.sparkles.color,
            emitting: false,
          })

    emitter.startFollow(sprite, 0, kind === 'water' ? 0 : headY * 0.6)
    emitter.setDepth(sprite.depth + LOBBY_LAYOUT.depth.effectBias)
    if (kind === 'snow') {
      emitter.explode(REACTION_CONFIG.sparkles.count)
    }
    state.emitter = emitter
  }

  styleOf(entityId: string): ReactionStyle | null {
    const state = this.states.get(entityId)
    if (!state) {
      return null
    }

    const { flash } = REACTION_CONFIG
    const elapsed = this.scene.time.now - state.startedAt
    const step = Math.floor(elapsed / flash.stepMs)
    const isFlashing = state.kind === 'fire' && step < flash.steps && step % 2 === 0
    return {
      lift: state.lift,
      tint: isFlashing ? flash.tint : REACTION_CONFIG[state.kind].tint,
      fill: isFlashing,
    }
  }

  update(): void {
    const now = this.scene.time.now
    for (const [entityId, state] of this.states) {
      if (now >= state.until) {
        this.stop(entityId)
      }
    }
  }

  stop(entityId: string): void {
    const state = this.states.get(entityId)
    if (!state) {
      return
    }

    this.scene.tweens.killTweensOf(state)
    if (state.emitter) {
      state.emitter.stop()
      retireLater(this.scene, this.retired, state.emitter, REACTION_CONFIG.sparkles.lifespanMs)
    }
    this.states.delete(entityId)
  }

  clear(): void {
    for (const entityId of [...this.states.keys()]) {
      this.stop(entityId)
    }
    destroyAll(this.retired)
  }
}

export { LobbyReactionLayer }
export type { ReactionStyle }
