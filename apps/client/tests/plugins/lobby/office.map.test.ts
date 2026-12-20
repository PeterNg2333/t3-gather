import { describe, expect, test } from 'vitest'
import { campusSign } from '@/shared/lobby/campus.catalog.ts'
import {
  lobbyCameraZoom,
  lobbyComposerInset,
  lobbyFocusOffset,
} from '@/engine/scenes/lobby-camera.helper.ts'
import { World } from '@/engine/world.ts'
import { LOBBY_CONFIG } from '@/plugins/lobby/constants.ts'
import { officeMap } from '@/plugins/lobby/office.map.ts'
import { aimedAngle, facingAngle, nearbyPortal, spawnFor } from '@/plugins/lobby/lobby.helper.ts'

describe('office map', () => {
  test('only usable signs and entrances advertise destinations, and only plants take water', () => {
    const objects = officeMap().objects!
    const signs = objects.filter((object) => object.interaction?.kind === 'warp')
    expect(signs).toHaveLength(6)
    for (const sign of signs) expect(campusSign(sign)).toMatch(/[↑↓←→]/)
    for (const object of objects) {
      if (object.interaction?.kind === 'game')
        expect(campusSign(object)).toBe(object.interaction.label)
      if (object.asset === 'plant-tall') expect(object.interaction?.label).toBe('Water plant')
      if (
        object.asset === 'water-cooler' ||
        object.asset === 'rug' ||
        object.id?.startsWith('window-box-')
      ) {
        expect(object.interaction).toBeUndefined()
        expect(campusSign(object)).toBeUndefined()
      }
    }
  })
  test('every walkable big-world tile is reachable from spawn, including Office 777, creek, bridges, and portals', () => {
    const layout = officeMap()
    const world = new World(layout)
    expect([world.width, world.height]).toEqual([64, 48])
    expect(world.spawnPoints).toHaveLength(15)
    expect(new Set(world.spawnPoints.map((point) => `${point.x},${point.y}`)).size).toBe(15)
    const visited = new Set<string>()
    const queue = [world.spawn]
    for (let index = 0; index < queue.length; index += 1) {
      const point = queue[index]
      const key = `${point.x},${point.y}`
      if (visited.has(key)) continue
      visited.add(key)
      for (const direction of ['up', 'down', 'left', 'right'] as const) {
        const next = world.step(point, direction)
        queue.push(next)
      }
    }
    const walkable = Array.from({ length: world.width * world.height }, (_, index) =>
      world.isWalkable(index % world.width, Math.floor(index / world.width)),
    ).filter(Boolean).length
    expect(visited.size).toBe(walkable)
    expect(world.portals).toHaveLength(3)
    expect(world.portalAt(4, 22)).toBeNull()
    expect(world.portals.map((portal) => portal.id).sort()).toEqual([
      'personal-base',
      'qq-farm',
      'tomato-kingdom',
    ])
    expect(world.zones.map((zone) => zone.label)).toEqual([
      'Office · 777',
      'Product team',
      'Meeting room',
      'Pantry',
      'CX team',
      'Grand plaza',
      'Game boulevard',
      'Cottage lane',
      'Shallow creek',
      'Spring orchard',
      'Summer cove',
      'Autumn grove',
      'Winter ridge',
      'PvP arena',
    ])
    const deskObjects = world.objects.filter(
      (object) => object.asset.startsWith('desk-') && object.asset !== 'desk-plain',
    )
    expect(deskObjects).toHaveLength(30)
    const deskAssets = new Set(deskObjects.map((object) => object.asset))
    expect([...deskAssets].sort()).toEqual([
      'desk-boba',
      'desk-cx',
      'desk-design',
      'desk-pc',
      'desk-pm',
      'desk-ultrawide',
    ])
    expect(world.floorAt(33, 22)).toBe('floor-river')
    expect(world.isWalkable(33, 22)).toBe(true)
    expect(world.floorAt(33, 18)).toBe('floor-bridge')
    expect(world.isWalkable(33, 18)).toBe(true)
    expect(
      world.objects.filter((object) => object.asset === 'rug' && object.layer === 'floor'),
    ).toHaveLength(5)
    for (const asset of [
      'plaza-fountain',
      'cherry-tree',
      'tree-ginkgo',
      'cafe-umbrella',
      'gachapon',
      'notice-board',
      'flower-planter',
      'treehouse',
      'picnic-blanket',
      'slot-water-balloon',
    ]) {
      expect(world.objects.some((object) => object.asset === asset)).toBe(true)
    }
    expect(world.objects.find((object) => object.id === 'water-balloon-booth')).toMatchObject({
      asset: 'slot-water-balloon',
      solid: true,
      interaction: { kind: 'game', label: 'Water Balloon', gameId: 'water-balloon-arena' },
    })
    expect(world.objects.find((object) => object.id === 'holdem-tavern')).toMatchObject({
      asset: 'slot-holdem-tavern',
      solid: true,
      interaction: {
        kind: 'game',
        label: 'Card Hall',
        gameId: 'card-hall',
        gameIds: ['big-two', 'texas-holdem'],
      },
    })
    expect(world.objects.find((object) => object.id === 'hk-tycoon-hall')).toMatchObject({
      asset: 'slot-hk-tycoon',
      solid: true,
      interaction: { kind: 'game', label: 'HK Tycoon', gameId: 'hk-tycoon' },
    })
    expect(world.objects.find((object) => object.id === 'fortune-shrine')).toMatchObject({
      asset: 'slot-fortune-shrine',
      solid: true,
      interaction: { kind: 'game', label: 'Fortune', gameId: 'fortune' },
    })
    expect(world.objects.filter((object) => object.asset === 'tree-ginkgo')).toHaveLength(3)
    for (const object of world.objects) {
      if (object.interaction?.kind === 'warp') {
        expect(world.isWalkable(object.interaction.to.x, object.interaction.to.y)).toBe(true)
      }
    }
    for (const uid of Array.from({ length: 15 }, (_, index) => `member-${index}`)) {
      const point = spawnFor(uid, world)
      expect(world.isWalkable(point.x, point.y)).toBe(true)
    }
  })

  test('portal prompts require standing on or immediately beside the portal', () => {
    const world = new World(officeMap())
    const farmPortal = world.portals.find((portal) => portal.id === 'qq-farm')!
    const tile = farmPortal.tiles[0]
    expect(nearbyPortal(world, { x: tile.x, y: tile.y + 1 })?.id).toBe('qq-farm')
    expect(nearbyPortal(world, { x: tile.x - 1, y: tile.y + 1 })).toBeNull()
    expect(nearbyPortal(world, world.spawn)).toBeNull()
  })

  test('throws use whole positive degrees for keyboard and pointer aim', () => {
    expect(facingAngle('up')).toBe(270)
    expect(aimedAngle({ x: 4, y: 4 }, { x: 4, y: 0 })).toBe(270)
    expect(aimedAngle({ x: 4, y: 4 }, { x: 5, y: 5 })).toBe(45)
  })

  test('farm presence stays in spawn camera interest while compact canvas clicks clear game entries', () => {
    const world = new World(officeMap())
    const tile = 32
    const preferredZoom = 1.5
    const enterMarginTiles = 2
    const halfViewW = 1280 / (2 * preferredZoom)
    const halfViewH = 660 / (2 * preferredZoom)
    for (const spawn of world.spawnPoints) {
      const centerX = (spawn.x + 0.5) * tile
      const centerY = (spawn.y + 0.5) * tile
      for (let slot = 0; slot < 6; slot += 1) {
        const fx = (LOBBY_CONFIG.farmPresenceOrigin.x + (slot % 3) + 0.5) * tile
        const fy = (LOBBY_CONFIG.farmPresenceOrigin.y + Math.floor(slot / 3) + 0.5) * tile
        expect(fx).toBeGreaterThanOrEqual(centerX - halfViewW - enterMarginTiles * tile)
        expect(fx).toBeLessThanOrEqual(centerX + halfViewW + enterMarginTiles * tile)
        expect(fy).toBeGreaterThanOrEqual(centerY - halfViewH - enterMarginTiles * tile)
        expect(fy).toBeLessThanOrEqual(centerY + halfViewH + enterMarginTiles * tile)
      }
    }
    const gameObjects = world.objects.filter((object) => object.interaction?.kind === 'game')
    const viewports = [
      { width: 1440, height: 900 },
      { width: 900, height: 500 },
      { width: 640, height: 480 },
      { width: 390, height: 320 },
      { width: 539, height: 772 },
      { width: 390, height: 844 },
    ]
    for (const { width, height } of viewports) {
      const frameW = Math.min(width, (height * 16) / 9)
      const frameH = (frameW * 9) / 16
      const canvasW = Math.floor(frameW)
      const canvasH = Math.floor(frameH)
      const zoom = lobbyCameraZoom(canvasW, canvasH, preferredZoom)
      for (const spawn of world.spawnPoints) {
        const halfW = canvasW / (2 * zoom)
        const halfH = canvasH / (2 * zoom)
        const camX = Math.max(halfW, Math.min(world.width * tile - halfW, (spawn.x + 0.5) * tile))
        const camY = Math.max(
          halfH,
          Math.min(
            world.height * tile - halfH,
            (spawn.y + 1) * tile - lobbyFocusOffset(canvasH, zoom, 0, lobbyComposerInset(canvasW)),
          ),
        )
        const tx = Math.floor((camX + (12 - canvasW / 2) / zoom) / tile)
        const ty = Math.floor((camY + (100 - canvasH / 2) / zoom) / tile)
        const hitGame = gameObjects.some(
          (object) =>
            tx >= object.x &&
            tx < object.x + object.w &&
            ty >= object.y &&
            ty < object.y + object.h,
        )
        expect(hitGame).toBe(false)
        expect(world.portalAt(tx, ty)).toBeNull()
      }
    }
  })
})
