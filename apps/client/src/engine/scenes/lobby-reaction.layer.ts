import type Phaser from 'phaser'
import type { TilePoint } from '@/engine/types.ts'
import type { FloorContactReaction } from '@/shared/lobby/theme.dto.ts'
import type { ProjectileKind } from '@/shared/types.ts'
import { resolveReaction, type ReactionKind } from '@/engine/elemental-reaction.helper.ts'
import { destroyAll, ensureSparkTexture, retireLater } from './lobby-art.helper.ts'
import { artScale, LOBBY_LAYOUT, tileToWorld } from './lobby-layout.helper.ts'

const REACTION_CONFIG = {
  fire: { durationMs: 2000, tint: 0xffac70 },
  water: { durationMs: 2000, tint: 0x7fb4ff },
  riverWetMs: 3000,
  snow: { durationMs: 1000, tint: 0xc9ecff },
  steam: { durationMs: 800, tint: 0xe8f1f4 },
  flash: { tint: 0xffe4b5, stepMs: 80, steps: 4 },
  hop: { heightPx: 7, durationMs: 140 },
  droplets: { color: 0x5aa7ff, frequencyMs: 70, lifespanMs: 450, gravityY: 320 },
  sparkles: { color: 0xf0fbff, count: 10, lifespanMs: 520 },
  confetti: {
    count: 36,
    lifespanMs: 1500,
    retireMs: 1650,
    gravityY: 160,
    colors: [0xf43f5e, 0xfbbf24, 0x38bdf8, 0x4ade80, 0xc084fc, 0xfb923c],
  },
  avatarHeightPx: 48,
} as const

const HEAT_PARTICLES = {
  fire: {
    frequency: 45,
    startScale: 1.2,
    endScale: 0,
    alpha: 0.95,
    tint: [0xffe05b, 0xff7b24, 0xf04b26],
  },
  steam: { frequency: 35, startScale: 2.4, endScale: 4, alpha: 0.6, tint: [0xffffff, 0xe0edf0] },
}

interface ReactionStyle {
  lift: number
  tint: number
  fill: boolean
}

interface ReactionState {
  kind: ReactionKind
  startedAt: number
  until: number
  lift: number
  emitter: Phaser.GameObjects.Particles.ParticleEmitter | null
  sprite: Phaser.GameObjects.Sprite | null
  ice: Phaser.GameObjects.Rectangle | null
}

interface PlayReactionOptions {
  hop?: boolean
  durationMs?: number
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

  contact(
    entityId: string,
    sprite: Phaser.GameObjects.Sprite | null,
    reaction: Exclude<FloorContactReaction, 'none'> = 'wet',
  ): void {
    const now = this.scene.time.now
    let incoming: ProjectileKind = 'water'
    if (reaction === 'freeze') incoming = 'snow'
    else if (reaction === 'burn') incoming = 'fire'
    const current = this.states.get(entityId)
    if (current && current.until > now) {
      if (current.kind === 'fire' && incoming !== 'fire') {
        this.play(entityId, incoming, sprite, { hop: false })
        return
      }
      if (current.kind === incoming) {
        current.until = Math.max(current.until, now + REACTION_CONFIG.riverWetMs)
        return
      }
      return
    }
    this.play(entityId, incoming, sprite, { hop: false, durationMs: REACTION_CONFIG.riverWetMs })
  }

  wade(entityId: string, sprite: Phaser.GameObjects.Sprite | null): void {
    this.contact(entityId, sprite, 'wet')
  }

  play(
    entityId: string,
    incoming: ProjectileKind,
    sprite: Phaser.GameObjects.Sprite | null,
    options?: PlayReactionOptions,
  ): void {
    const now = this.scene.time.now
    const kind = resolveReaction(this.states.get(entityId), incoming, now)
    this.stop(entityId)
    const scale = artScale(this.tileSize)
    const durationMs =
      kind === incoming && options?.durationMs
        ? options.durationMs
        : REACTION_CONFIG[kind].durationMs
    const state: ReactionState = {
      kind,
      startedAt: now,
      until: now + durationMs,
      lift: 0,
      emitter: null,
      sprite,
      ice: null,
    }
    this.states.set(entityId, state)

    if (incoming === 'water' && options?.hop !== false) {
      this.scene.tweens.add({
        targets: state,
        lift: -REACTION_CONFIG.hop.heightPx * 3 * scale,
        duration: REACTION_CONFIG.hop.durationMs,
        ease: 'Quad.easeOut',
        yoyo: true,
      })
    }

    if (sprite === null) {
      return
    }

    const headY = -REACTION_CONFIG.avatarHeightPx * scale
    const sparkKey = ensureSparkTexture(this.scene)
    if (kind === 'fire' || kind === 'steam') {
      const heat = HEAT_PARTICLES[kind]
      state.emitter = this.scene.add.particles(0, 0, sparkKey, {
        x: { min: -10 * scale, max: 10 * scale },
        y: { min: headY * 0.5, max: headY * 0.15 },
        speedX: { min: -12, max: 12 },
        speedY: { min: -70, max: -30 },
        lifespan: REACTION_CONFIG.sparkles.lifespanMs,
        frequency: heat.frequency,
        scale: { start: heat.startScale * scale, end: heat.endScale * scale },
        alpha: { start: heat.alpha, end: 0 },
        tint: heat.tint,
      })
      state.emitter.startFollow(sprite)
      state.emitter.setDepth(sprite.depth + LOBBY_LAYOUT.depth.effectBias)
      return
    }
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
      state.ice = this.scene.add
        .rectangle(sprite.x, sprite.y + headY * 0.5, 32 * scale, 46 * scale, 0x91ddff, 0.4)
        .setStrokeStyle(2 * scale, 0xe3f8ff, 0.9)
        .setDepth(sprite.depth + LOBBY_LAYOUT.depth.effectBias)
    }
    state.emitter = emitter
  }

  playConfetti(tilePoint: TilePoint): void {
    const scale = artScale(this.tileSize)
    const center = tileToWorld(tilePoint, this.tileSize)
    const sparkKey = ensureSparkTexture(this.scene)
    const { confetti } = REACTION_CONFIG
    const emitter = this.scene.add.particles(center.x, center.y, sparkKey, {
      speed: { min: 60 * scale, max: 180 * scale },
      angle: { min: 0, max: 360 },
      gravityY: confetti.gravityY * scale,
      lifespan: { min: 900, max: confetti.lifespanMs },
      scale: { start: 1.4 * scale, end: 0.3 * scale },
      alpha: { start: 1, end: 0 },
      rotate: { min: 0, max: 360 },
      tint: [...confetti.colors],
      emitting: false,
    })
    emitter.setDepth(LOBBY_LAYOUT.depth.bubbles + 1)
    emitter.explode(confetti.count)
    retireLater(this.scene, this.retired, emitter, confetti.retireMs)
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
      if (state.emitter && state.sprite) {
        state.emitter.setDepth(state.sprite.depth + LOBBY_LAYOUT.depth.effectBias)
      }
      if (state.ice && state.sprite) {
        state.ice.setPosition(
          state.sprite.x,
          state.sprite.y - REACTION_CONFIG.avatarHeightPx * artScale(this.tileSize) * 0.5,
        )
        state.ice.setDepth(state.sprite.depth + LOBBY_LAYOUT.depth.effectBias)
      }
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
    state.ice?.destroy()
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
