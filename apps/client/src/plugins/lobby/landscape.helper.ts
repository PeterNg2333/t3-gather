import type Phaser from 'phaser'
import { ensureDrawnTexture } from '@/engine/scenes/lobby-art.helper.ts'
import { LOBBY_LAYOUT, sortDepth } from '@/engine/scenes/lobby-layout.helper.ts'
import { SEASON_ART, seasonAt } from '@/shared/lobby/seasons.catalog.ts'
import type { LobbyEnvironment } from '@/shared/lobby/theme.dto.ts'
import { CHUNK_SIZE, CHUNKS, LANDSCAPE, TERRAIN, terrainAt } from './landscape.catalog.ts'
import { CHUNK_PIXELS, noise, paintChunk, terrainThemeSignature } from './terrain.helper.ts'

type Art = Phaser.GameObjects.Graphics

const rock = (art: Art, x: number, y: number, w: number) => {
  art.fillStyle(0x36452b, 0.25).fillEllipse(x + 1, y, w * 1.25, w * 0.51)
  const sides = [
    [-0.5, -0.18],
    [-0.31, -0.56],
    [0.14, -0.64],
    [0.43, -0.45],
    [0.5, -0.12],
    [0.22, 0.07],
    [-0.29, 0.03],
  ]
  const points = sides.map(([u, v]) => ({ x: x + w * u, y: y + w * v }))
  art.beginPath().moveTo(points[0].x, points[0].y)
  for (const point of points.slice(1)) art.lineTo(point.x, point.y)
  art.closePath().fillStyle(0x9e8d76).fillPath().lineStyle(1.3, 0x695337).strokePath()
  art.beginPath().moveTo(points[0].x, points[0].y)
  for (const point of points.slice(1, 4)) art.lineTo(point.x, point.y)
  art
    .lineTo(x + w * 0.11, y - w * 0.18)
    .closePath()
    .fillStyle(0xcdbda1)
    .fillPath()
  art
    .lineStyle(1, 0xffebc8)
    .lineBetween(points[1].x + 1, points[1].y + 1, points[2].x, points[2].y + 1)
}

const post = (art: Art, x: number, y: number) => {
  art.fillStyle(0x643c24).fillRect(x - 4, y - 23, 8, 26)
  art.fillStyle(0xbd8042).fillRect(x - 3, y - 22, 6, 24)
  art.fillStyle(0xe2ab65).fillRect(x - 3, y - 22, 3, 23)
  art.fillStyle(0xffdb92).fillRect(x - 3, y - 22, 6, 3)
  art.fillStyle(0x7b4a24).fillRect(x - 1, y - 14, 2, 2)
}

const fence = (art: Art, start: boolean) => {
  art.fillStyle(0x563a23, 0.22).fillEllipse(17, 0, 39, 7)
  for (const y of [-18, -8]) {
    art.fillStyle(0x673e21).fillRect(0, y, 32, 8)
    art.fillStyle(0xad6a37).fillRect(0, y + 1, 32, 5)
    art.fillStyle(0xf2c581).fillRect(0, y + 1, 32, 2)
  }
  if (start) post(art, 1, 0)
  post(art, 31, 0)
}

const pier = (art: Art, x: number, y: number) => {
  art.fillStyle(0x623c27).fillRect(0, -32, 32, 32)
  for (let i = 0; i < 4; i++) {
    const left = i * 8
    art.fillStyle((x + i) % 3 ? 0xc78b53 : 0xd6a163).fillRect(left, -32, 7, 31)
    art.fillStyle(0xf5c588).fillRect(left, -32, 1, 31)
    art
      .fillStyle(0x805331)
      .fillRect(left + 4, -28, 1.5, 1.5)
      .fillRect(left + 4, -5, 1.5, 1.5)
  }
  if (terrainAt(x + 1, y) !== TERRAIN.pier) {
    art.fillStyle(0x163c40, 0.42).fillRect(32, -29, 4, 34)
    art.fillStyle(0x69391f).fillRect(30, -32, 3, 32)
  }
  if (terrainAt(x, y + 1) !== TERRAIN.pier) {
    art.fillStyle(0x163c40, 0.45).fillRect(0, 4, 34, 8)
    art.fillStyle(0x69391f).fillRect(0, 1, 32, 6)
    art.fillStyle(0x9c6336).fillRect(0, 1, 32, 3)
  }
  for (const dy of [-1, 1]) {
    if (terrainAt(x, y + dy) === TERRAIN.pier) continue
    const top = dy < 0 ? -32 : 0
    art.fillStyle(0x744425).fillRect(0, top - 2, 32, 5)
    art.fillStyle(0xedba73).fillRect(0, top - 2, 32, 2)
    if (x % 2 === 1) post(art, 16, top)
  }
}

const details = (art: Art, x: number, y: number) => {
  const kind = terrainAt(x, y)
  const seed = noise(x + 13, y + 1)
  if (kind === TERRAIN.trail) {
    for (let i = 0; i < 4; i++) {
      art
        .fillStyle(i % 2 ? 0xb28a4b : 0xffe9af, 0.6)
        .fillEllipse(7 + noise(x + i, y) * 18, -7 - noise(y + i, x) * 18, 2 + seed * 4, 1.7)
    }
    return
  }
  if (kind !== TERRAIN.lawn && kind !== TERRAIN.meadow) return
  if (seed > 0.44) return
  const { grass, bloom } = SEASON_ART[seasonAt(x + 0.5, y + 0.5)]
  for (let i = 0; i < 3; i++) {
    const u = 4 + noise(x * 3 + i, y) * 24
    const v = -6 - noise(y * 3 + i, x) * 19
    art.fillStyle(grass[0], 0.58).fillTriangle(u, v, u - 3, v - 4, u + 1, v - 2)
    art.fillStyle(grass[1], 0.82).fillTriangle(u, v, u + 1, v - 3, u + 4, v - 5)
    if (seed > 0.08) continue
    art.fillStyle(bloom, 0.95).fillCircle(u, v - 4, 2.2)
    art.fillStyle(0xeda33b).fillCircle(u, v - 4, 1)
  }
}

const ensureTerrainTexture = (scene: Phaser.Scene, environment?: LobbyEnvironment): string => {
  const signature = terrainThemeSignature(environment)
  const key = signature === 'default' ? 'lobby:terrain' : `lobby:terrain:${signature}`
  if (!scene.textures.exists(key)) {
    const samples = CHUNK_PIXELS / CHUNK_SIZE
    const surface = scene.textures.createCanvas(
      key,
      LANDSCAPE.width * samples,
      LANDSCAPE.height * samples,
    )
    if (!surface) return key
    const context = surface.getContext()
    const pixels = context.createImageData(CHUNK_PIXELS, CHUNK_PIXELS)
    for (const { x, y } of CHUNKS) {
      paintChunk(pixels.data, x, y, environment)
      context.putImageData(pixels, x * samples, y * samples)
    }
    surface.refresh()
    surface.setFilter(1)
  }
  return key
}

const paintGround = (
  scene: Phaser.Scene,
  size: number,
  environment?: LobbyEnvironment,
): Phaser.GameObjects.Image => {
  const key = ensureTerrainTexture(scene, environment)
  return scene.add
    .image(0, 0, key)
    .setOrigin(0)
    .setDisplaySize(size * LANDSCAPE.width, size * LANDSCAPE.height)
    .setDepth(LOBBY_LAYOUT.depth.floor + 0.2)
}

const addFeature = (scene: Phaser.Scene, x: number, y: number, size: number) => {
  const tile = terrainAt(x, y)
  const art = scene.add
    .graphics()
    .setPosition(x * size, (y + 1) * size)
    .setScale(size / 32)
    .setDepth(sortDepth(y + 1))
  if (tile === TERRAIN.fence) fence(art, terrainAt(x - 1, y) !== tile)
  if (tile === TERRAIN.rock) {
    art.setDepth(LOBBY_LAYOUT.depth.decorBase)
    rock(art, 16, -5, 21 + noise(x, y) * 6)
    rock(art, 25, -3, 10)
  }
  if (tile === TERRAIN.pier) {
    art.setDepth(LOBBY_LAYOUT.depth.decorBase - 0.1)
    pier(art, x, y)
  }
}

const addWater = (art: Art, x: number, y: number) => {
  if (noise(x + 59, y) < 0.42) return
  for (let i = 0; i < 2; i++) {
    const u = (0.1 + noise(3 * x + i, 7 * y) * 0.8) * 32
    const v = (0.2 + noise(11 * y, i + 5 * x) * 0.6) * 32
    const width = 3 + noise(x, y + i) * 9
    art.fillStyle(0xd8ffef, 0.2 + noise(x + i, y) * 0.51).fillRect(u, v, width, 1.3)
    if (i === 0) art.fillStyle(0xeaffff, 0.5).fillRect(u - 3, v + 2, 3, 1.3)
  }
}

const patchImage = (
  scene: Phaser.Scene,
  chunk: { x: number; y: number },
  size: number,
  water: boolean,
) => {
  const edge = CHUNK_SIZE * 32
  const key = `lobby:${water ? 'reflections' : 'details'}:${chunk.x},${chunk.y}`
  ensureDrawnTexture(scene, key, edge, edge, (art) => {
    for (let i = 0; i < CHUNK_SIZE * CHUNK_SIZE; i++) {
      const dx = i % CHUNK_SIZE
      const dy = Math.floor(i / CHUNK_SIZE)
      const x = chunk.x + dx
      const y = chunk.y + dy
      if ((terrainAt(x, y) === TERRAIN.sea) !== water) continue
      art.save().translateCanvas(dx * 32, (water ? dy : dy + 1) * 32)
      if (water) addWater(art, x, y)
      else details(art, x, y)
      art.restore()
    }
  })
  return scene.add
    .image(chunk.x * size, chunk.y * size, key)
    .setOrigin(0)
    .setScale(size / 32)
    .setDepth(LOBBY_LAYOUT.depth.floor + (water ? 0.33 : 0.3))
}

interface LandscapeHandle {
  setEnvironment(environment?: LobbyEnvironment): void
}

const drawLandscape = (
  scene: Phaser.Scene,
  size: number,
  environment?: LobbyEnvironment,
): LandscapeHandle => {
  const ground = paintGround(scene, size, environment)
  const detailPatches: Phaser.GameObjects.Image[] = []
  const sea: Phaser.GameObjects.Image[] = []
  for (const chunk of CHUNKS) {
    let hasWater = false
    let hasDetails = false
    for (let i = 0; i < CHUNK_SIZE * CHUNK_SIZE; i++) {
      const x = chunk.x + (i % CHUNK_SIZE)
      const y = chunk.y + Math.floor(i / CHUNK_SIZE)
      const kind = terrainAt(x, y)
      if (kind === TERRAIN.sea) hasWater = true
      else if (kind === TERRAIN.fence || kind === TERRAIN.rock || kind === TERRAIN.pier)
        addFeature(scene, x, y, size)
      else hasDetails = true
    }
    if (hasDetails) detailPatches.push(patchImage(scene, chunk, size, false))
    if (hasWater) sea.push(patchImage(scene, chunk, size, true))
  }
  const applyDetailVisibility = (env?: LobbyEnvironment) => {
    const visible = env?.hideMeadowBlades !== true
    for (const patch of detailPatches) patch.setVisible(visible)
  }
  applyDetailVisibility(environment)
  scene.tweens.add({
    targets: sea,
    alpha: 0.23,
    x: '+=3',
    y: '+=1',
    duration: 1850,
    ease: 'Sine.InOut',
    yoyo: true,
    repeat: -1,
  })
  let activeKey = ground.texture?.key ?? 'lobby:terrain'
  return {
    setEnvironment: (next) => {
      const nextKey = ensureTerrainTexture(scene, next)
      if (ground.active && typeof ground.setTexture === 'function') {
        ground.setTexture(nextKey)
      }
      if (
        activeKey !== nextKey &&
        activeKey !== 'lobby:terrain' &&
        scene.textures.exists(activeKey)
      ) {
        scene.textures.remove(activeKey)
      }
      activeKey = nextKey
      applyDetailVisibility(next)
    },
  }
}
export { drawLandscape }
export type { LandscapeHandle }
