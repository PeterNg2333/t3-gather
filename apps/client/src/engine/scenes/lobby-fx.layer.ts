import type Phaser from 'phaser'
import {
  admit,
  createFxBudget,
  effectEndMs,
  release,
  viewportFactor,
  type FxBudget,
  type FxSharedLoad,
  type FxSlots,
} from '@/engine/fx-timeline.helper.ts'
import { FX_RUNTIME } from '@/shared/lobby/fx.constants.ts'
import type { TilePoint } from '@/engine/types.ts'
import type { EffectSpec, FxDepth, FxLayer } from '@/shared/lobby/fx.types.ts'
import { drawerFor, type PieceContext } from './fx-piece.registry.ts'
import { hexToNumber } from './lobby-art.helper.ts'
import { artScale, LOBBY_LAYOUT, sortDepth } from './lobby-layout.helper.ts'

const FX_LAYER_CONFIG = {
  groundDepth: 5,
  overheadDepth: LOBBY_LAYOUT.depth.nameTags - 1,
  skyDepth: LOBBY_LAYOUT.depth.bubbles - 50_000,
  shake: [
    { durationMs: 0, intensity: 0 },
    { durationMs: 150, intensity: 0.003 },
    { durationMs: 250, intensity: 0.006 },
  ],
  flashMs: [0, 90, 180],
  reducedMotionQuery: '(prefers-reduced-motion: reduce)',
} as const

interface FxPlayOptions {
  reduced?: boolean
  skipMs?: number
}

interface FxHandle {
  objects: Set<Phaser.GameObjects.GameObject>
  timers: Phaser.Time.TimerEvent[]
  tweens: Phaser.Tweens.Tween[]
  budget: FxBudget
  finished: boolean
}

interface PendingEffect {
  spec: EffectSpec
  at: TilePoint
  options: FxPlayOptions
}

class LobbyFxLayer {
  private readonly slots: FxSlots<PendingEffect> = { running: 0, queued: [] }
  private readonly handles = new Set<FxHandle>()
  private readonly load: FxSharedLoad = { particles: 0 }
  private lastFlashAt = Number.NEGATIVE_INFINITY

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly tileSize: number,
  ) {}

  get activeCount(): number {
    return this.handles.size
  }

  get queuedCount(): number {
    return this.slots.queued.length
  }

  play(spec: EffectSpec, at: TilePoint, options: FxPlayOptions = {}): void {
    const pending = { spec, at, options }
    if (admit(this.slots, pending) === 'start') this.start(pending)
  }

  clear(): void {
    for (const handle of [...this.handles]) this.destroy(handle)
    this.slots.running = 0
    this.slots.queued.length = 0
  }

  private start({ spec, at, options }: PendingEffect): void {
    const budget = createFxBudget(this.load)
    const handle: FxHandle = { objects: new Set(), timers: [], tweens: [], budget, finished: false }
    this.handles.add(handle)
    const reduced = options.reduced ?? this.prefersReducedMotion()
    const skipMs = Math.max(0, options.skipMs ?? 0)
    const factor = this.performanceFactor()
    if (skipMs === 0) {
      this.shake(spec, reduced)
      this.flash(spec, reduced)
    }
    for (const layer of spec.layers) {
      const lost = Math.max(0, skipMs - layer.startMs)
      if (lost >= layer.durationMs) continue
      const trimmed =
        lost > 0 ? { ...layer, startMs: 0, durationMs: layer.durationMs - lost } : layer
      handle.timers.push(
        this.scene.time.delayedCall(Math.max(0, layer.startMs - skipMs), () => {
          if (!handle.finished) this.spawn(handle, spec, trimmed, at, reduced, factor)
        }),
      )
    }
    const remaining = Math.max(0, effectEndMs(spec) - skipMs)
    handle.timers.push(this.scene.time.delayedCall(remaining, () => this.finish(handle)))
  }

  private performanceFactor(): number {
    const fps = this.scene.game?.loop?.actualFps
    return typeof fps === 'number' && fps > 0 && fps < FX_RUNTIME.lowFps
      ? FX_RUNTIME.lowFpsFactor
      : 1
  }

  private flash(spec: EffectSpec, reduced: boolean): void {
    if (reduced || spec.flash === 0) return
    const now = this.scene.time.now ?? 0
    if (now - this.lastFlashAt < FX_RUNTIME.flashMinGapMs) return
    this.lastFlashAt = now
    this.scene.cameras.main.flash?.(FX_LAYER_CONFIG.flashMs[spec.flash], 255, 255, 255)
  }

  private spawn(
    handle: FxHandle,
    spec: EffectSpec,
    layer: FxLayer,
    at: TilePoint,
    reduced: boolean,
    performance: number,
  ): void {
    const camera = this.scene.cameras.main
    const anchor =
      layer.anchor === 'screen'
        ? { x: camera.worldView.centerX, y: camera.worldView.centerY }
        : { x: (at.x + 0.5) * this.tileSize, y: (at.y + 1) * this.tileSize }
    const context: PieceContext = {
      scene: this.scene,
      layer,
      budget: handle.budget,
      artScale: artScale(this.tileSize),
      tileSize: this.tileSize,
      factor: viewportFactor(camera.width, camera.height) * performance,
      reduced,
      tint: hexToNumber(spec.palette[layer.color]),
      anchor,
      depth: this.depthOf(layer.depth, anchor.y),
      track: (object) => {
        handle.objects.add(object)
        return object
      },
      trackTween: (tween) => {
        handle.tweens.push(tween)
        return tween
      },
      later: (delayMs, run) => {
        handle.timers.push(this.scene.time.delayedCall(delayMs, run))
      },
    }
    drawerFor(layer.piece)(context)
  }

  private depthOf(depth: FxDepth, anchorY: number): number {
    if (depth === 'ground') return FX_LAYER_CONFIG.groundDepth
    if (depth === 'overhead') return FX_LAYER_CONFIG.overheadDepth
    if (depth === 'sky') return FX_LAYER_CONFIG.skyDepth
    return sortDepth(anchorY / this.tileSize) + LOBBY_LAYOUT.depth.effectBias
  }

  private shake(spec: EffectSpec, reduced: boolean): void {
    if (reduced || spec.shake === 0) return
    const { durationMs, intensity } = FX_LAYER_CONFIG.shake[spec.shake]!
    this.scene.cameras.main.shake(durationMs, intensity)
  }

  private prefersReducedMotion(): boolean {
    return globalThis.matchMedia?.(FX_LAYER_CONFIG.reducedMotionQuery).matches ?? false
  }

  private finish(handle: FxHandle): void {
    if (handle.finished) return
    this.destroy(handle)
    const next = release(this.slots)
    if (next) this.start(next)
  }

  private destroy(handle: FxHandle): void {
    handle.finished = true
    for (const timer of handle.timers) timer.remove(false)
    handle.timers.length = 0
    for (const tween of handle.tweens) tween.stop()
    handle.tweens.length = 0
    this.load.particles = Math.max(0, this.load.particles - handle.budget.used('particles'))
    for (const object of handle.objects) {
      this.scene.tweens.killTweensOf(object)
      if ('list' in object && Array.isArray(object.list))
        for (const child of object.list) this.scene.tweens.killTweensOf(child)
      object.destroy()
    }
    handle.objects.clear()
    this.handles.delete(handle)
  }
}

export { LobbyFxLayer }
export type { FxPlayOptions }
