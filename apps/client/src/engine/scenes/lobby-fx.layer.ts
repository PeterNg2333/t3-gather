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
} from '@/engine/fx/fx-timeline.helper.ts'
import { SKILL_AREA, type WalkableCheck } from '@/engine/skill/skill-area.helper.ts'
import { FX_RUNTIME } from '@/shared/lobby/fx/fx.constants.ts'
import type { FxAim, FxPlayOptions, SkillAreaMark, TilePoint } from '@/engine/types.ts'
import type { EffectSpec, FxDepth, FxLayer, FxMotif } from '@/shared/lobby/fx/fx.types.ts'
import { drawerFor, type PieceContext } from '@/engine/fx/fx-piece.registry.ts'
import { hexToNumber } from './lobby-art.helper.ts'
import {
  drawFloorCircle,
  fillAndStroke,
  FLOOR_MARK,
  floorConePoints,
  floorRadii,
  type FloorClip,
} from './lobby-floor-mark.helper.ts'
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
  mark: { fadeMs: 200, turnMs: 6000, stepShare: 0.125 },
} as const

interface FxHandle {
  objects: Set<Phaser.GameObjects.GameObject>
  timers: Phaser.Time.TimerEvent[]
  tweens: Phaser.Tweens.Tween[]
  budget: FxBudget
  finished: boolean
}

interface Placement {
  at: TilePoint
  aim: FxAim | null
  reduced: boolean
  factor: number
}

interface MarkStyle {
  tint: number
  motif: FxMotif
  reduced: boolean
  ms: number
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
    private readonly walkable?: WalkableCheck,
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
    const area = options.aim?.area
    if (area && area.durationMs > skipMs)
      this.mark(handle, area, at, {
        tint: hexToNumber(spec.palette.primary),
        motif: spec.layers.find((layer) => layer.motif !== 'none')?.motif ?? 'runes',
        reduced,
        ms: area.durationMs - skipMs,
      })
    for (const layer of spec.layers) {
      const lost = Math.max(0, skipMs - layer.startMs)
      if (lost >= layer.durationMs) continue
      const trimmed =
        lost > 0 ? { ...layer, startMs: 0, durationMs: layer.durationMs - lost } : layer
      handle.timers.push(
        this.scene.time.delayedCall(Math.max(0, layer.startMs - skipMs), () => {
          if (!handle.finished)
            this.spawn(handle, spec, trimmed, { at, aim: options.aim ?? null, reduced, factor })
        }),
      )
    }
    const remaining = Math.max(0, effectEndMs(spec), area?.durationMs ?? 0) - skipMs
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

  private spawn(handle: FxHandle, spec: EffectSpec, layer: FxLayer, placement: Placement): void {
    const { at, aim, reduced, factor: performance } = placement
    const camera = this.scene.cameras.main
    const target = aim ? this.feet(aim.target) : null
    const anchor =
      layer.anchor === 'screen'
        ? { x: camera.worldView.centerX, y: camera.worldView.centerY }
        : layer.anchor === 'target' && target && layer.piece !== 'projectile'
          ? target
          : this.feet(at)
    const context: PieceContext = {
      scene: this.scene,
      layer,
      pictures: spec.pictures ?? [],
      budget: handle.budget,
      artScale: artScale(this.tileSize),
      tileSize: this.tileSize,
      factor: viewportFactor(camera.width, camera.height) * performance,
      reduced,
      tint: hexToNumber(spec.palette[layer.color]),
      anchor,
      toward: target,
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

  private feet(point: TilePoint): { x: number; y: number } {
    return { x: (point.x + 0.5) * this.tileSize, y: (point.y + 1) * this.tileSize }
  }

  private floorClip(): FloorClip | null {
    const walkable = this.walkable
    if (!walkable) return null
    const size = this.tileSize
    return {
      floor: (x, y) => walkable(Math.floor(x / size), Math.floor(y / size)),
      step: size * FX_LAYER_CONFIG.mark.stepShare,
    }
  }

  private mark(handle: FxHandle, area: SkillAreaMark, at: TilePoint, style: MarkStyle) {
    const { fillAlpha, lineAlpha, lineWidth } = FLOOR_MARK
    const size = this.tileSize
    const origin = this.feet(at)
    const angle = (area.angleDeg * Math.PI) / 180
    const heading = { x: Math.cos(angle), y: Math.sin(angle) }
    const reach = (area.reachTiles + SKILL_AREA.bodyRadiusTiles) * size
    const graphics = this.scene.add
      .graphics()
      .setDepth(FX_LAYER_CONFIG.groundDepth)
      .fillStyle(style.tint, fillAlpha)
      .lineStyle(lineWidth, style.tint, lineAlpha)
    handle.objects.add(graphics)
    if (area.shape === 'circle') {
      const reachPx = area.reachTiles * size
      const center = { x: origin.x + heading.x * reachPx, y: origin.y + heading.y * reachPx }
      this.markCircle(handle, graphics, center, area, style)
    } else if (area.shape === 'cone') {
      const spread = (SKILL_AREA.coneHalfAngleDeg * Math.PI) / 180
      const points = floorConePoints(origin, angle, spread, reach, this.floorClip())
      fillAndStroke(graphics, points)
    } else {
      const half =
        ((area.shape === 'line' ? SKILL_AREA.lineHalfWidthTiles : 0) + SKILL_AREA.bodyRadiusTiles) *
        size
      const side = { x: -heading.y * half, y: heading.x * half }
      const tip = { x: origin.x + heading.x * reach, y: origin.y + heading.y * reach }
      graphics
        .beginPath()
        .moveTo(origin.x + side.x, origin.y + side.y)
        .lineTo(tip.x + side.x, tip.y + side.y)
        .lineTo(tip.x - side.x, tip.y - side.y)
        .lineTo(origin.x - side.x, origin.y - side.y)
        .closePath()
        .fillPath()
        .strokePath()
    }
    const { fadeMs } = FX_LAYER_CONFIG.mark
    this.scene.tweens.add({
      targets: graphics,
      alpha: 0,
      delay: Math.max(0, style.ms - fadeMs),
      duration: Math.min(fadeMs, style.ms),
    })
  }

  private markCircle(
    handle: FxHandle,
    graphics: Phaser.GameObjects.Graphics,
    center: { x: number; y: number },
    area: SkillAreaMark,
    style: MarkStyle,
  ) {
    const radius = (area.radiusTiles + SKILL_AREA.bodyRadiusTiles) * this.tileSize
    const radii = floorRadii(center, radius, this.floorClip())
    const draw = (turn: number) =>
      drawFloorCircle(graphics, center, radius, radii, {
        tint: style.tint,
        motif: style.motif,
        turn,
      })
    draw(0)
    if (style.reduced) return
    handle.tweens.push(
      this.scene.tweens.addCounter({
        from: 0,
        to: Math.PI * 2,
        duration: FX_LAYER_CONFIG.mark.turnMs,
        repeat: -1,
        onUpdate: (tween) => draw(tween.getValue() ?? 0),
      }),
    )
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
      const children: unknown[] = 'list' in object && Array.isArray(object.list) ? object.list : []
      this.scene.tweens.killTweensOf([object, ...children])
      object.destroy()
    }
    handle.objects.clear()
    this.handles.delete(handle)
  }
}

export { LobbyFxLayer }
