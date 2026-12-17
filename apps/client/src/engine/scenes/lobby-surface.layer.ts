import type Phaser from 'phaser'
import { LOBBY_SURFACE_CONFIG as SURFACE } from '@/engine/constants.ts'
import type { LobbyEntity, TilePoint, WorldMap } from '@/engine/types.ts'
import type {
  LobbyEnvironment,
  LobbyFloorChunk,
  LobbySurfaceCover,
} from '@/shared/lobby/theme.dto.ts'
import type { ProjectileKind } from '@/shared/types.ts'
import { LOBBY_LAYOUT } from './lobby-layout.helper.ts'
import {
  extractRoundStoneZones,
  isSurfaceBlanketTile,
  isSurfaceGroundTile,
  isSurfaceRoadTile,
  isSurfaceSeasonActive,
  paintRoadDustingCanvas,
  paintSurfaceCanvas,
  parseHexInt,
  parseHexRgb,
  type Rgb,
  type RoundStoneZone,
} from './lobby-surface-art.helper.ts'
import { paintCoastalIceCanvas } from './lobby-surface-ice.helper.ts'
import { SurfaceFootprintPool, SurfacePuffPool } from './lobby-surface-pools.helper.ts'
import {
  buildCarveColors,
  carveSurfaceSegment,
  createSurfaceCanvas,
  destroySurfaceCanvas,
  drawSurfaceSprites,
  pressSurfaceStep,
  restoreSurfaceSpot,
  type CarveBrushColors,
  type DynamicSurfaceCanvas,
} from './lobby-surface-brush.helper.ts'

interface CarvedZone {
  x: number
  y: number
  radius: number
  ageMs: number
  lifeMs: number
  carved: boolean
}

interface StrideState {
  x: number
  y: number
  left: boolean
}

const FOOTPRINT_FLOOR_SET = new Set<string>(SURFACE.footprintFloors)
const CARVE_FLOOR_SET = new Set<string>(SURFACE.carveFloors)

class LobbySurfaceLayer {
  private readonly scene: Phaser.Scene
  private readonly world: WorldMap
  private readonly tileSize: number
  private readonly cover: LobbySurfaceCover
  private readonly environment: LobbyEnvironment
  private readonly roundZones: readonly RoundStoneZone[]
  private readonly carveKinds: ReadonlySet<ProjectileKind>
  private readonly restoreKinds: ReadonlySet<ProjectileKind>
  private readonly carveColors: CarveBrushColors
  private readonly stepShadow: Rgb
  private readonly stepLip: Rgb
  private readonly stepPuffTint: number
  private readonly carvePuffTint: number
  private readonly footprints: SurfaceFootprintPool
  private readonly carvedZones: CarvedZone[] = []
  private readonly puffs: SurfacePuffPool
  private readonly strides = new Map<string, StrideState>()
  private groundSurface: DynamicSurfaceCanvas | null = null
  private roadSurface: DynamicSurfaceCanvas | null = null
  private iceSurface: DynamicSurfaceCanvas | null = null
  private regrowTimerMs = 0

  constructor(
    scene: Phaser.Scene,
    world: WorldMap,
    tileSize: number,
    cover: LobbySurfaceCover,
    environment: LobbyEnvironment = {},
    chunks?: readonly LobbyFloorChunk[],
  ) {
    this.scene = scene
    this.world = world
    this.tileSize = tileSize
    this.cover = cover
    this.environment = environment
    this.roundZones = extractRoundStoneZones(chunks)
    this.carveKinds = new Set(cover.carve?.by ?? [])
    this.restoreKinds = new Set(cover.carve?.restoreBy ?? [])
    this.carveColors = buildCarveColors(
      cover.carve?.wallColor ?? cover.palette.trailWall,
      cover.carve?.floorColor ?? cover.palette.trailFloor,
      cover.palette.trailRim,
    )
    this.stepShadow = parseHexRgb(cover.footprints?.color ?? cover.palette.shadow, [146, 181, 208])
    this.stepLip = parseHexRgb(cover.palette.trailRim ?? '#ffffff', [255, 255, 255])
    this.stepPuffTint = parseHexInt(cover.footprints?.puffColor, 0xe8f6ff)
    this.carvePuffTint = parseHexInt(cover.carve?.puffColor, 0xffffff)
    drawSurfaceSprites(scene)
    this.puffs = new SurfacePuffPool(scene, world.height, tileSize)
    this.footprints = new SurfaceFootprintPool(
      scene,
      tileSize,
      parseHexInt(cover.footprints?.color, 0x9ab8d0),
      Boolean(cover.footprints?.enabled),
    )
    this.createSurfaces()
  }

  update(deltaMs: number, entities: readonly LobbyEntity[]): void {
    if (this.footprints.active) {
      this.trackFootprints(entities)
      this.footprints.update(deltaMs)
    }
    this.advanceCarvedZones(deltaMs)
    this.puffs.update(deltaMs)
  }

  handleProjectile(from: TilePoint, to: TilePoint, kind: ProjectileKind, impacted: boolean): void {
    if (this.carveKinds.has(kind)) {
      this.carveAlongPath(from, to, impacted)
    } else if (this.restoreKinds.has(kind) && impacted) {
      this.restoreAt(to)
    }
  }

  grassRevealAt(tileX: number, tileY: number): number {
    return isSurfaceSeasonActive(tileX, tileY, this.cover, this.environment) ? 0 : 1
  }

  destroy(): void {
    destroySurfaceCanvas(this.scene, this.groundSurface)
    destroySurfaceCanvas(this.scene, this.roadSurface)
    destroySurfaceCanvas(this.scene, this.iceSurface)
    this.groundSurface = null
    this.roadSurface = null
    this.iceSurface = null
    this.footprints.destroy()
    this.puffs.destroy()
    this.carvedZones.length = 0
    this.strides.clear()
  }

  private createSurfaces(): void {
    this.groundSurface = createSurfaceCanvas(
      this.scene,
      this.world,
      this.tileSize,
      'ground',
      LOBBY_LAYOUT.depth.floor + 0.4,
      (ctx, w, px) => paintSurfaceCanvas(ctx, w, this.cover, px, this.environment),
    )
    if (this.cover.roadDusting && (this.cover.roadDusting.opacity ?? 0.72) > 0) {
      this.roadSurface = createSurfaceCanvas(
        this.scene,
        this.world,
        this.tileSize,
        'road',
        LOBBY_LAYOUT.depth.floor + 0.55,
        (ctx, w, px) =>
          paintRoadDustingCanvas(ctx, w, this.cover, this.roundZones, px, this.environment),
      )
    }
    if (this.cover.seaIce?.enabled) {
      this.iceSurface = createSurfaceCanvas(
        this.scene,
        this.world,
        this.tileSize,
        'ice',
        LOBBY_LAYOUT.depth.floor + 0.56,
        (ctx, w, px) => paintCoastalIceCanvas(ctx, w, this.cover, px),
      )
    }
  }

  private trackFootprints(entities: readonly LobbyEntity[]): void {
    const seen = new Set<string>()
    for (const entity of entities) {
      seen.add(entity.id)
      const { px, py, moving } = entity.motion
      const prev = this.strides.get(entity.id)
      if (!prev) {
        this.strides.set(entity.id, { x: px, y: py, left: true })
        continue
      }
      if (!moving) {
        prev.x = px
        prev.y = py
        continue
      }
      const dx = px - prev.x
      const dy = py - prev.y
      const dist = Math.hypot(dx, dy)
      if (dist < SURFACE.footprintStepTiles) continue
      const fromX = prev.x + 0.5
      const fromY = prev.y + 0.88
      prev.x = px
      prev.y = py
      prev.left = !prev.left
      this.stampFootprint(fromX, fromY, px + 0.5, py + 0.88, dx / dist, dy / dist, prev.left)
    }
    for (const id of this.strides.keys()) {
      if (!seen.has(id)) this.strides.delete(id)
    }
  }

  private stampFootprint(
    fromX: number,
    fromY: number,
    tileX: number,
    tileY: number,
    dirX: number,
    dirY: number,
    leftFoot: boolean,
  ): void {
    const floor = this.world.floorAt(Math.floor(tileX), Math.floor(tileY))
    if (
      !floor ||
      !FOOTPRINT_FLOOR_SET.has(floor) ||
      !isSurfaceSeasonActive(tileX, tileY, this.cover, this.environment) ||
      this.isCarvedAt(tileX, tileY) ||
      !this.footprints.active
    ) {
      return
    }

    if (
      this.groundSurface &&
      isSurfaceBlanketTile(this.world, Math.floor(tileX), Math.floor(tileY))
    ) {
      pressSurfaceStep(
        this.groundSurface.ctx,
        fromX,
        fromY,
        tileX,
        tileY,
        this.stepShadow,
        this.stepLip,
      )
      this.groundSurface.texture.refresh()
      this.recordCarvedZone(tileX, tileY, 0.35, false, SURFACE.footprintLifeMs)
    }

    const [footX, footY] = this.footprints.stamp(tileX, tileY, dirX, dirY, leftFoot)
    this.puffs.emit(
      footX * this.tileSize,
      footY * this.tileSize,
      -dirX * 0.014,
      -0.016,
      0.48,
      0.18,
      SURFACE.stepPuffLifeMs,
      this.stepPuffTint,
    )
  }

  private carveAlongPath(from: TilePoint, to: TilePoint, impacted: boolean): void {
    const x0 = from.x + 0.5
    const y0 = from.y + 0.5
    const x1 = to.x + 0.5
    const y1 = to.y + 0.5
    const tx = Math.floor(x1)
    const ty = Math.floor(y1)
    const floor = this.world.floorAt(tx, ty)
    const onGround = floor !== null && CARVE_FLOOR_SET.has(floor)
    const onRoad = isSurfaceRoadTile(this.world, tx, ty, this.roundZones)
    if (!onGround && !onRoad) return

    const radius = impacted ? SURFACE.carveImpactRadiusTiles : SURFACE.carveTrailRadiusTiles
    if (this.groundSurface && isSurfaceBlanketTile(this.world, tx, ty)) {
      carveSurfaceSegment(this.groundSurface.ctx, x0, y0, x1, y1, radius, this.carveColors, false)
      this.groundSurface.texture.refresh()
    }
    if (this.roadSurface && (onRoad || isSurfaceGroundTile(this.world, tx, ty))) {
      carveSurfaceSegment(
        this.roadSurface.ctx,
        x0,
        y0,
        x1,
        y1,
        radius * 0.9,
        this.carveColors,
        true,
      )
      this.roadSurface.texture.refresh()
    }

    this.recordCarvedZone(x1, y1, radius, true)
    this.footprints.clearIn(x1, y1, radius)
    const puffCount = impacted ? 3 : 1
    for (let i = 0; i < puffCount; i += 1) {
      const spread = (i - (puffCount - 1) / 2) * 0.22 * this.tileSize
      this.puffs.emit(
        x1 * this.tileSize + spread,
        y1 * this.tileSize,
        spread * 0.0003,
        -0.02 - (i % 2) * 0.006,
        impacted ? 0.92 : 0.62,
        0.75,
        SURFACE.carvePuffLifeMs,
        this.carvePuffTint,
      )
    }
  }

  private recordCarvedZone(
    x: number,
    y: number,
    radius: number,
    carved: boolean,
    customLifeMs?: number,
  ): void {
    const lifeMs = customLifeMs ?? this.cover.carve?.regrowMs ?? SURFACE.carveLifeMs
    const existing = this.carvedZones.find(
      (zone) =>
        zone.carved === carved && Math.hypot(zone.x - x, zone.y - y) < SURFACE.carveMinSpacingTiles,
    )
    if (existing) {
      existing.radius = Math.max(existing.radius, radius)
      existing.ageMs = 0
      existing.lifeMs = lifeMs
      return
    }
    if (this.carvedZones.length >= SURFACE.carvePoolSize) this.carvedZones.shift()
    this.carvedZones.push({ x, y, radius, ageMs: 0, lifeMs, carved })
  }

  private restoreAt(point: TilePoint): void {
    const tileX = point.x + 0.5
    const tileY = point.y + 0.5
    const radius = SURFACE.restoreRadiusTiles
    if (restoreSurfaceSpot(this.groundSurface, tileX, tileY, radius, 1)) {
      this.groundSurface?.texture.refresh()
    }
    if (restoreSurfaceSpot(this.roadSurface, tileX, tileY, radius, 1)) {
      this.roadSurface?.texture.refresh()
    }
    const limitSq = radius * radius
    for (let i = this.carvedZones.length - 1; i >= 0; i -= 1) {
      const zone = this.carvedZones[i]
      if ((zone.x - tileX) ** 2 + (zone.y - tileY) ** 2 <= limitSq) {
        this.carvedZones.splice(i, 1)
      }
    }
  }

  private advanceCarvedZones(deltaMs: number): void {
    if (this.carvedZones.length === 0) return
    this.regrowTimerMs += deltaMs
    const shouldPaint = this.regrowTimerMs >= SURFACE.regrowTickMs
    if (shouldPaint) this.regrowTimerMs = 0
    let groundDirty = false
    let roadDirty = false
    for (let i = this.carvedZones.length - 1; i >= 0; i -= 1) {
      const zone = this.carvedZones[i]
      zone.ageMs += deltaMs
      const progress = zone.ageMs / zone.lifeMs
      if (shouldPaint && progress > SURFACE.carveFadeStart) {
        const alpha = progress >= 1 ? 1 : 0.14
        if (restoreSurfaceSpot(this.groundSurface, zone.x, zone.y, zone.radius * 1.35, alpha)) {
          groundDirty = true
        }
        if (restoreSurfaceSpot(this.roadSurface, zone.x, zone.y, zone.radius * 1.35, alpha)) {
          roadDirty = true
        }
      }
      if (zone.ageMs >= zone.lifeMs) this.carvedZones.splice(i, 1)
    }
    if (groundDirty) this.groundSurface?.texture.refresh()
    if (roadDirty) this.roadSurface?.texture.refresh()
  }

  private isCarvedAt(tileX: number, tileY: number): boolean {
    return this.carvedZones.some(
      (zone) =>
        zone.carved && (zone.x - tileX) ** 2 + (zone.y - tileY) ** 2 <= zone.radius * zone.radius,
    )
  }
}

export { LobbySurfaceLayer }
