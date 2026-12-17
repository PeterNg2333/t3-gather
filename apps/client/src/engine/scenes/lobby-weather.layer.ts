import type Phaser from 'phaser'
import { LOBBY_AMBIENT_CONFIG as AMBIENT } from '@/engine/constants.ts'
import type { WorldMap } from '@/engine/types.ts'
import type { LobbyWeather, WeatherParticleShape } from '@/shared/lobby/theme.dto.ts'
import { ensureDrawnTexture } from './lobby-art.helper.ts'
import { LOBBY_LAYOUT } from './lobby-layout.helper.ts'
import { isIndoorTile, parseHexInt } from './lobby-surface-art.helper.ts'

interface WeatherParticle {
  sprite: Phaser.GameObjects.Image
  phase: number
  speed: number
  depthScale: number
  tint: number
}

interface WeatherSplash {
  sprite: Phaser.GameObjects.Image
  ageMs: number
  lifeMs: number
}

const SHAPE_DEFAULTS: Readonly<
  Record<
    WeatherParticleShape,
    {
      density: number
      vx: number
      vy: number
      sway: number
      alpha: number
      colors: readonly number[]
    }
  >
> = {
  dot: {
    density: 96,
    vx: 0.008,
    vy: 0.036,
    sway: 0.018,
    alpha: 0.9,
    colors: [0xffffff, 0xeaf7ff, 0xd8eefc],
  },
  streak: {
    density: 120,
    vx: -0.075,
    vy: 0.36,
    sway: 0,
    alpha: 0.62,
    colors: [0xcce7ff, 0xa8d4fa, 0xe8f6ff],
  },
  petal: {
    density: 64,
    vx: 0.016,
    vy: 0.022,
    sway: 0.024,
    alpha: 0.85,
    colors: [0xffc7dc, 0xffa6c9, 0xffe4ef],
  },
  leaf: {
    density: 56,
    vx: 0.018,
    vy: 0.026,
    sway: 0.026,
    alpha: 0.88,
    colors: [0xf59e0b, 0xea580c, 0xd97706],
  },
  spark: {
    density: 48,
    vx: 0.006,
    vy: -0.024,
    sway: 0.014,
    alpha: 0.86,
    colors: [0xfde047, 0xfb923c, 0xfef08a],
  },
}

const wrapCoord = (value: number, min: number, span: number): number => {
  if (span <= 0) return value
  const offset = (value - min) % span
  return min + (offset < 0 ? offset + span : offset)
}

const ensureWeatherTexture = (scene: Phaser.Scene, shape: WeatherParticleShape): string => {
  const key = AMBIENT.weatherTextures[shape]
  if (shape === 'dot') {
    return ensureDrawnTexture(scene, key, 12, 12, (g) => {
      g.fillStyle(0xffffff, 0.45).fillCircle(6, 6, 5.5)
      g.fillStyle(0xffffff, 0.96).fillCircle(6, 6, 3.2)
    })
  }
  if (shape === 'streak') {
    return ensureDrawnTexture(scene, key, 18, 4, (g) => {
      g.fillStyle(0xffffff, 0.25).fillRect(0, 1, 18, 2)
      g.fillStyle(0xffffff, 0.92).fillRect(4, 1, 12, 1.6)
    })
  }
  if (shape === 'petal') {
    return ensureDrawnTexture(scene, key, 10, 8, (g) => {
      g.fillStyle(0xffffff, 0.92).fillEllipse(5, 4, 8, 5)
    })
  }
  if (shape === 'leaf') {
    return ensureDrawnTexture(scene, key, 12, 8, (g) => {
      g.fillStyle(0xffffff, 0.92).fillTriangle(1, 4, 6, 1, 11, 4)
      g.fillStyle(0xffffff, 0.92).fillTriangle(1, 4, 6, 7, 11, 4)
    })
  }
  return ensureDrawnTexture(scene, key, 10, 10, (g) => {
    g.fillStyle(0xffffff, 0.4).fillCircle(5, 5, 4.5)
    g.fillStyle(0xffffff, 0.95).fillCircle(5, 5, 2)
  })
}

class LobbyWeatherLayer {
  private readonly scene: Phaser.Scene
  private readonly world: WorldMap
  private readonly tileSize: number
  private readonly weather: LobbyWeather
  private readonly particles: WeatherParticle[] = []
  private readonly splashes: WeatherSplash[] = []
  private atmosphere: Phaser.GameObjects.Rectangle | null = null
  private lastCamWidth = 0
  private lastCamHeight = 0
  private splashCursor = 0
  private splashTimerMs = 0
  private elapsed = 0

  constructor(scene: Phaser.Scene, world: WorldMap, tileSize: number, weather: LobbyWeather) {
    this.scene = scene
    this.world = world
    this.tileSize = tileSize
    this.weather = weather
    this.populateParticles()
    this.populateSplashes()
    this.createAtmosphere()
  }

  update(deltaMs: number): void {
    this.elapsed += deltaMs
    const defaults = SHAPE_DEFAULTS[this.weather.shape]
    const view = this.scene.cameras.main.worldView
    const pad = AMBIENT.weatherPadPx
    const minX = view.x - pad
    const minY = view.y - pad
    const spanX = Math.max(this.tileSize * 8, view.width + pad * 2)
    const spanY = Math.max(this.tileSize * 6, view.height + pad * 2)
    const windX = this.weather.windX ?? defaults.vx
    const fallY = this.weather.fallSpeed ?? defaults.vy
    const swayAmp = this.weather.sway ?? defaults.sway
    const baseAlpha = this.weather.alpha ?? defaults.alpha
    const streakAngle = this.weather.shape === 'streak' ? Math.atan2(fallY, windX) : null
    const flutters = this.weather.shape === 'petal' || this.weather.shape === 'leaf'

    for (const item of this.particles) {
      const sway = swayAmp > 0 ? Math.sin(this.elapsed * 0.0022 + item.phase) * swayAmp : 0
      const nextX = wrapCoord(item.sprite.x + (windX * item.speed + sway) * deltaMs, minX, spanX)
      const nextY = wrapCoord(item.sprite.y + fallY * item.speed * deltaMs, minY, spanY)
      const tileX = Math.floor(nextX / this.tileSize)
      const tileY = Math.floor(nextY / this.tileSize)
      const outdoor =
        this.world.floorAt(tileX, tileY) !== null && !isIndoorTile(this.world, tileX, tileY)
      item.sprite
        .setAlpha(outdoor ? baseAlpha * (0.55 + item.depthScale * 0.4) : 0)
        .setPosition(nextX, nextY)
      if (streakAngle !== null) item.sprite.setRotation(streakAngle)
      else if (flutters)
        item.sprite.setRotation(Math.sin(this.elapsed * 0.0025 + item.phase) * 0.85)
    }

    this.updateSplashes(deltaMs, minX, minY, spanX, spanY)
    this.updateAtmosphere()
  }

  destroy(): void {
    for (const item of this.particles) item.sprite.destroy()
    for (const splash of this.splashes) splash.sprite.destroy()
    this.atmosphere?.destroy()
    this.atmosphere = null
    this.particles.length = 0
    this.splashes.length = 0
  }

  private populateParticles(): void {
    const defaults = SHAPE_DEFAULTS[this.weather.shape]
    const count = this.weather.density ?? defaults.density
    const colors =
      this.weather.colors && this.weather.colors.length > 0
        ? this.weather.colors.map((hex) => parseHexInt(hex, 0xffffff))
        : defaults.colors
    const textureKey = ensureWeatherTexture(this.scene, this.weather.shape)
    const widthPx = Math.max(1, this.world.width * this.tileSize)
    const heightPx = Math.max(1, this.world.height * this.tileSize)
    const depth = LOBBY_LAYOUT.depth.sortBase + this.world.height + 2
    for (let i = 0; i < count; i += 1) {
      const depthScale = 0.45 + (i % 3) * 0.28
      const tint = colors[i % colors.length]
      const sprite = this.scene.add
        .image((i * 173 + 64) % widthPx, (i * 131 + 160) % heightPx, textureKey)
        .setTint(tint)
        .setAlpha(this.weather.alpha ?? defaults.alpha)
        .setScale(depthScale)
        .setDepth(depth)
      this.particles.push({
        sprite,
        phase: i * 0.9,
        speed: 0.65 + (i % 5) * 0.18,
        depthScale,
        tint,
      })
    }
  }

  private populateSplashes(): void {
    if (!this.weather.splashColor) return
    const tint = parseHexInt(this.weather.splashColor, 0xd8f0ff)
    const splashKey = ensureDrawnTexture(
      this.scene,
      AMBIENT.weatherTextures.splash,
      16,
      10,
      (g) => {
        g.lineStyle(1.4, 0xffffff, 0.85).strokeEllipse(8, 5, 13, 6)
      },
    )
    const depth = LOBBY_LAYOUT.depth.decorBase - 0.15
    for (let i = 0; i < AMBIENT.weatherSplashPoolSize; i += 1) {
      const sprite = this.scene.add
        .image(-100, -100, splashKey)
        .setTint(tint)
        .setVisible(false)
        .setDepth(depth)
      this.splashes.push({ sprite, ageMs: 0, lifeMs: 0 })
    }
  }

  private createAtmosphere(): void {
    const atmosphere = this.weather.atmosphere
    if (!atmosphere || atmosphere.opacity <= 0) return
    const cam = this.scene.cameras.main
    this.lastCamWidth = Math.max(1, cam.width)
    this.lastCamHeight = Math.max(1, cam.height)
    const rect = this.scene.add.rectangle(
      0,
      0,
      this.lastCamWidth,
      this.lastCamHeight,
      parseHexInt(atmosphere.tint, 0x1e3a5f),
      atmosphere.opacity,
    )
    if (typeof rect.setOrigin === 'function') rect.setOrigin(0, 0)
    if (typeof rect.setScrollFactor === 'function') rect.setScrollFactor(0)
    rect.setDepth(LOBBY_LAYOUT.depth.sortBase + this.world.height + 3)
    this.atmosphere = rect
  }

  private updateSplashes(
    deltaMs: number,
    minX: number,
    minY: number,
    spanX: number,
    spanY: number,
  ): void {
    if (this.splashes.length === 0) return
    this.splashTimerMs += deltaMs
    if (this.splashTimerMs >= 55) {
      this.splashTimerMs = 0
      const seed = (this.splashCursor * 73 + Math.floor(this.elapsed)) % 997
      const wx = minX + ((seed * 37) % Math.max(1, Math.floor(spanX)))
      const wy = minY + ((seed * 91) % Math.max(1, Math.floor(spanY)))
      const tx = Math.floor(wx / this.tileSize)
      const ty = Math.floor(wy / this.tileSize)
      if (this.world.floorAt(tx, ty) !== null && !isIndoorTile(this.world, tx, ty)) {
        const entry = this.splashes[this.splashCursor % this.splashes.length]
        this.splashCursor += 1
        entry.ageMs = 0
        entry.lifeMs = AMBIENT.weatherSplashLifeMs
        entry.sprite.setPosition(wx, wy).setScale(0.35).setAlpha(0.7).setVisible(true)
      }
    }
    for (const splash of this.splashes) {
      if (splash.lifeMs <= 0) continue
      splash.ageMs += deltaMs
      if (splash.ageMs >= splash.lifeMs) {
        splash.lifeMs = 0
        splash.sprite.setVisible(false)
        continue
      }
      const p = splash.ageMs / splash.lifeMs
      splash.sprite.setScale(0.35 + p * 0.9).setAlpha(0.7 * (1 - p))
    }
  }

  private updateAtmosphere(): void {
    const atmosphere = this.weather.atmosphere
    if (!this.atmosphere || !atmosphere) return
    const cam = this.scene.cameras.main
    const width = Math.max(1, cam.width)
    const height = Math.max(1, cam.height)
    if (
      (width !== this.lastCamWidth || height !== this.lastCamHeight) &&
      typeof this.atmosphere.setSize === 'function'
    ) {
      this.lastCamWidth = width
      this.lastCamHeight = height
      this.atmosphere.setSize(width, height)
    }
    if (atmosphere.pulse && atmosphere.pulse > 0) {
      const wave = Math.sin(this.elapsed * 0.0012) * atmosphere.pulse
      this.atmosphere.setAlpha(Math.max(0, Math.min(0.6, atmosphere.opacity + wave)))
    }
  }
}

export { LobbyWeatherLayer }
