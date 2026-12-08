import type Phaser from 'phaser'
import {
  admit,
  createFxBudget,
  effectEndMs,
  release,
  viewportFactor,
  type FxSlots,
} from '@/engine/fx-timeline.helper.ts'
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
  reducedMotionQuery: '(prefers-reduced-motion: reduce)',
} as const

interface FxHandle {
  objects: Set<Phaser.GameObjects.GameObject>
  timers: Phaser.Time.TimerEvent[]
  finished: boolean
}

interface PendingEffect {
  spec: EffectSpec
  at: TilePoint
}

class LobbyFxLayer {
  private readonly slots: FxSlots<PendingEffect> = { running: 0, queued: [] }
  private readonly handles = new Set<FxHandle>()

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

  play(spec: EffectSpec, at: TilePoint): void {
    if (admit(this.slots, { spec, at }) === 'start') this.start({ spec, at })
  }

  clear(): void {
    for (const handle of [...this.handles]) this.destroy(handle)
    this.slots.running = 0
    this.slots.queued.length = 0
  }

  private start({ spec, at }: PendingEffect): void {
    const handle: FxHandle = { objects: new Set(), timers: [], finished: false }
    this.handles.add(handle)
    const budget = createFxBudget()
    const reduced = this.prefersReducedMotion()
    this.shake(spec, reduced)
    for (const layer of spec.layers) {
      handle.timers.push(
        this.scene.time.delayedCall(layer.startMs, () => {
          if (!handle.finished) this.spawn(handle, spec, layer, at, budget, reduced)
        }),
      )
    }
    handle.timers.push(this.scene.time.delayedCall(effectEndMs(spec), () => this.finish(handle)))
  }

  private spawn(
    handle: FxHandle,
    spec: EffectSpec,
    layer: FxLayer,
    at: TilePoint,
    budget: ReturnType<typeof createFxBudget>,
    reduced: boolean,
  ): void {
    const camera = this.scene.cameras.main
    const anchor =
      layer.anchor === 'screen'
        ? { x: camera.worldView.centerX, y: camera.worldView.centerY }
        : { x: (at.x + 0.5) * this.tileSize, y: (at.y + 1) * this.tileSize }
    const context: PieceContext = {
      scene: this.scene,
      layer,
      budget,
      artScale: artScale(this.tileSize),
      tileSize: this.tileSize,
      factor: viewportFactor(camera.width, camera.height),
      reduced,
      tint: hexToNumber(spec.palette[layer.color]),
      anchor,
      depth: this.depthOf(layer.depth, anchor.y),
      track: (object) => {
        handle.objects.add(object)
        return object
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
