import { describe, expect, test, vi } from 'vitest'
import { LOBBY_AMBIENT_CONFIG } from '@/engine/constants.ts'
import { LobbyScene } from '@/engine/scenes/LobbyScene.ts'
import { LobbyAmbientLayer } from '@/engine/scenes/lobby-ambient.layer.ts'
import { World } from '@/engine/world.ts'
import { LobbyNavigation } from '@/plugins/lobby/navigation.service.ts'
import { findPath } from '@/engine/pathfinding.helper.ts'
import { ARENA, STAGE, inArena } from '@/shared/lobby/arena/arena.helper.ts'
import { officeMap } from '@/plugins/lobby/office.map.ts'
import { LobbyMeadowLayer } from '@/engine/scenes/lobby-meadow.layer.ts'
import { sortDepth } from '@/engine/scenes/lobby-layout.helper.ts'
import { createLandmarks } from '@/engine/scenes/lobby-landmarks.helper.ts'
import {
  attachFakePhaserRuntime,
  createEntity,
  createStubLoader,
  createTheme,
  fn,
} from '../../engine/lobby-scene.fixture.ts'

vi.mock('phaser', () => ({
  default: { Scene: class {}, Renderer: { Events: { RESTORE_WEBGL: 'restorewebgl' } } },
}))

const fixture = () => {
  const world = new World(officeMap())
  const theme = createTheme('default', '#9dc267')
  const scene = new LobbyScene({ world, theme, fallbackTheme: theme }, createStubLoader())
  const runtime = attachFakePhaserRuntime(scene)
  return { world, scene, runtime }
}

describe('Campus scenery', () => {
  test('the café, booth and cottage connect to the street without grass through their floors', () => {
    const { world } = fixture()
    for (const [x, y] of [
      [7, 16],
      [8, 16],
    ] as const)
      expect(world.floorAt(x, y)).toBe('floor-deck')
    for (const [x, y] of [
      [18, 21],
      [37, 17],
      [40, 21],
      [41, 24],
      [23, 22],
    ] as const)
      expect(world.floorAt(x, y)).toBe('floor-road-v')
    expect(world.isWalkable(31, 20)).toBe(true)
    expect(world.isWalkable(37, 17)).toBe(true)
    expect(world.floorAt(9, 22)).toBe('floor-trail')
    expect(world.floorAt(12, 30)).toBe(LOBBY_AMBIENT_CONFIG.meadowFloor)
    expect(world.floorAt(12, 18)).toBe('floor-road-h')
    for (let x = 4; x <= 35; x++) expect(world.isWalkable(x, 17)).toBe(true)
    for (let y = 22; y <= 26; y++) expect(world.isWalkable(36, y)).toBe(true)
    expect(
      world.objects.some(
        (o) => ['sofa', 'armchair'].includes(o.asset) || o.id?.startsWith('workshop-'),
      ),
    ).toBe(false)
    expect(world.objectAt(1, 2)?.id).toBe('tree-104')
    expect(world.objectAt(1, 24)?.id).toBe('cherry-tree-106')
    const ids = world.objects.flatMap((object) => (object.id ? [object.id] : []))
    expect(new Set(ids).size).toBe(ids.length)
    expect(world.floorAt(10, 22)).toBe('floor-grass')
    for (const object of world.objects.filter((o) => o.solid)) {
      for (let i = 0; i < object.w * object.h; i++) {
        const x = object.x + (i % object.w)
        const y = object.y + Math.floor(i / object.w)
        expect(world.tileAt(x, y)).not.toBe('wall')
        expect(world.objectAt(x, y)?.id).toBe(object.id)
      }
    }
  })

  test('the stage and its approaches are clear, with PvP only inside the rim', () => {
    const { world } = fixture()
    for (let x = ARENA.x; x < ARENA.x + ARENA.w; x++) {
      for (let y = ARENA.y; y < ARENA.y + ARENA.h; y++) {
        expect(world.isWalkable(x, y)).toBe(true)
        expect(inArena({ x, y })).toBe(world.floorAt(x, y) === 'floor-deck')
      }
    }
    for (let y = STAGE.y; y < STAGE.y + STAGE.h; y++) {
      const west = { x: STAGE.x - 1, y }
      const east = { x: STAGE.x + STAGE.w, y }
      expect(findPath(world, west, east)).toHaveLength(STAGE.w + 1)
      expect(world.step(east, 'left').x).toBe(east.x - 1)
    }
    for (let x = STAGE.x; x < STAGE.x + STAGE.w; x++) {
      const north = { x, y: STAGE.y - 1 }
      const south = { x, y: STAGE.y + STAGE.h }
      expect(findPath(world, north, south)).toHaveLength(STAGE.h + 1)
      expect(world.step(south, 'up').y).toBe(south.y - 1)
    }
  })

  test('each Office doorway lane leads straight into the hall and back outside', () => {
    const { world } = fixture()
    for (const x of [22, 23, 24, 25]) {
      const nav = new LobbyNavigation(world, { x, y: 13 }, vi.fn())
      for (const y of [10, 13]) {
        nav.walkTo({ x, y }, null)
        for (let step = 0; step < 10; step++) {
          nav.update(75, null)
          expect(nav.state.px).toBe(x)
        }
        expect(nav.tile).toEqual({ x, y })
      }
    }
  })

  test('the inner window aisle spans both wings and only the four doorway lanes open outside', () => {
    const { world } = fixture()
    for (let x = 5; x <= 43; x++) {
      const doorway = x >= 22 && x <= 25
      expect(world.step({ x, y: 10 }, 'down')).toEqual({ x, y: 11 })
      expect(world.floorAt(x, 11)).toBe(doorway ? 'floor-road-v' : 'floor-carpet')
      expect(world.isWalkable(x, 12)).toBe(doorway)
      expect(world.step({ x, y: 13 }, 'up')).toEqual({ x, y: doorway ? 12 : 13 })
    }
    const start = { x: 5, y: 11 }
    const end = { x: 43, y: 11 }
    const path = findPath(world, start, end)
    expect(path).toHaveLength(end.x - start.x)
    expect(path?.every(({ y }) => y === 11)).toBe(true)
    expect(world.step(start, 'left')).toEqual(start)
    expect(world.step(end, 'right')).toEqual(end)
  })

  test('diagonal walking slides along both Office walls without cutting corners', () => {
    const { world } = fixture()
    for (const [x, direction] of [
      [5, 'down-left'],
      [43, 'down-right'],
    ] as const) {
      const nav = new LobbyNavigation(world, { x, y: 10 }, vi.fn())
      nav.update(150, direction)
      expect(nav.tile).toEqual({ x, y: 11 })
      nav.update(300, direction)
      expect(nav.tile).toEqual({ x, y: 11 })
    }
    const nav = new LobbyNavigation(world, { x: 21, y: 11 }, vi.fn())
    nav.update(150, 'down-right')
    expect(nav.tile).toEqual({ x: 22, y: 11 })
    nav.update(220, 'down-right')
    expect(nav.tile).toEqual({ x: 23, y: 12 })
    const continuous = new LobbyNavigation(world, { x: 21, y: 11 }, vi.fn())
    for (let i = 0; i < 23; i++) continuous.update(16, 'down-right')
    expect(continuous.tile).toEqual(nav.tile)
  })

  test('a desk and its chair lead to the same seated tile instead of the aisle in front of the wall', () => {
    const { world } = fixture()
    for (const y of [8, 9]) {
      const arrived = vi.fn()
      const nav = new LobbyNavigation(world, { x: 17, y: 10 }, arrived)
      const target = world.objectAt(17, y)!
      nav.walkTo({ x: 17, y }, target)
      for (let i = 0; i < 10; i++) nav.update(80, null)
      expect(nav.tile).toEqual({ x: 17, y: 9 })
      expect(arrived).toHaveBeenCalledWith(target)
    }
  })

  test('wind moves the grass between steps, bends under two walkers and recovers without allocating more sprites', () => {
    const { world, scene, runtime } = fixture()
    const layer = new LobbyMeadowLayer(scene, world, 32)
    const images = runtime.ofKind('image')
    expect(images.length).toBeGreaterThan(100)
    const a = createEntity('a', 12, 30)
    const b = createEntity('b', 13, 30)
    a.motion.moving = b.motion.moving = true
    b.motion.facing = 'left'
    layer.update(0, [])
    const heights = images.map((image) => Number(image.scaleY))
    const flattened = () => images.filter((image, i) => Number(image.scaleY) < heights[i] * 0.7)
    layer.update(100, [])
    expect(images.some((image) => fn(image, 'setFrame').mock.calls.length > 1)).toBe(true)
    expect(flattened()).toHaveLength(0)
    for (let i = 0; i < 6; i++) {
      a.motion.px = 12 + i * 0.16
      b.motion.px = 14 - i * 0.16
      a.motion.py = b.motion.py = 30.1
      layer.update(40, [a, b])
    }
    const touched = flattened()
    expect(touched.length).toBeGreaterThanOrEqual(4)
    expect(touched.some((image) => image.depth < sortDepth(31.1))).toBe(true)
    expect(touched.some((image) => image.depth > sortDepth(31.1))).toBe(true)
    a.motion.py = 18
    b.motion.px = 7
    b.motion.py = 17
    expect(world.floorAt(b.motion.px, b.motion.py)).toBe('floor-deck')
    layer.update(100, [a, b])
    expect(flattened().length).toBeGreaterThan(0)
    for (let i = 0; i < 10; i++) layer.update(100, [a, b])
    expect(flattened()).toHaveLength(0)
    expect(runtime.ofKind('image')).toHaveLength(images.length)
    layer.destroy()
    expect(images.every((image) => image.destroyed)).toBe(true)
  })

  test('grass flattens within a step, stays down briefly and then springs back', () => {
    const { world, scene, runtime } = fixture()
    const layer = new LobbyMeadowLayer(scene, world, 32)
    const images = runtime.ofKind('image')
    const walker = createEntity('walker', 12, 30)
    walker.motion.moving = true
    layer.update(0, [])
    const height = images.map((image) => Number(image.scaleY))
    const lowest = () => Math.min(...images.map((image, i) => Number(image.scaleY) / height[i]))
    layer.update(90, [walker])
    expect(lowest()).toBeLessThan(0.25)
    layer.update(180, [])
    expect(lowest()).toBeLessThan(0.25)
    for (let i = 0; i < 12; i++) layer.update(100, [])
    expect(lowest()).toBeGreaterThan(0.75)
    layer.destroy()
  })

  test('only a canopy between the player and the camera fades', () => {
    const { world, scene, runtime } = fixture()
    const layer = new LobbyAmbientLayer(scene, world, 32)
    const tree = scene.add.sprite(0, 0, 'tree').setPosition(12.5 * 32, 32 * 32)
    Object.assign(tree, { displayWidth: 64, displayHeight: 96 })
    layer.render([tree])
    const alpha = fn(runtime.ofKind('sprite')[0], 'setAlpha')
    const walker = createEntity('guest', 12, 30, { isSelf: true })
    layer.update(16, [walker])
    expect(alpha.mock.lastCall?.[0]).toBeCloseTo(0.28)
    walker.motion.py = 31
    layer.update(16, [walker])
    expect(alpha).toHaveBeenLastCalledWith(1)
    walker.motion.py = 30
    walker.motion.px = 15
    layer.update(16, [walker])
    expect(alpha).toHaveBeenLastCalledWith(1)
    layer.destroy()
  })

  test('grass and lawn show temporary flattened blades and a leaf while paving and rocks stay clear', () => {
    const { world, scene, runtime } = fixture()
    const layer = new LobbyAmbientLayer(scene, world, 32)
    layer.render()
    const walker = createEntity('walker', 12, 18)
    walker.motion.moving = true
    layer.update(16, [walker])
    walker.motion.px++
    layer.update(16, [walker])
    const released = () =>
      runtime.ofKind('image').filter((mote) => fn(mote, 'setVisible').mock.lastCall?.[0] === true)
    expect(released()).toHaveLength(0)
    walker.motion.py = 30
    layer.update(16, [walker])
    expect(released()).toHaveLength(2)
    layer.update(600, [walker])
    expect(released()).toHaveLength(0)
    walker.motion.px = 17
    walker.motion.py = 26
    expect(world.floorAt(17, 26)).toBe('floor-lawn')
    layer.update(16, [walker])
    expect(released()).toHaveLength(2)
    layer.update(600, [walker])
    expect(released()).toHaveLength(0)
    walker.motion.px = 22
    walker.motion.py = 39
    layer.update(16, [walker])
    expect(released()).toHaveLength(0)
    layer.destroy()
    expect(runtime.ofKind('image').every((item) => item.destroyed)).toBe(true)
  })

  test('the fountain moves with its object, pulses and ripples, and respects replacement artwork', () => {
    const { world, scene, runtime } = fixture()
    const fountain = world.objects.find((o) => o.id === 'plaza-fountain')!
    const { update: draw, destroy } = createLandmarks(
      scene,
      [
        { ...fountain, x: 8, y: 3 },
        { ...fountain, imageUrl: 'custom' },
      ],
      32,
    )
    const layers = runtime.ofKind('graphics')
    expect(layers).toHaveLength(1)
    const water = layers[0]
    expect([water.x, water.y]).toEqual([288, 160])
    draw(0)
    const droplets = fn(water, 'fillCircle')
    const first = droplets.mock.calls[0]
    expect(fn(water, 'strokeEllipse')).toHaveBeenCalled()
    droplets.mockClear()
    draw(1)
    expect(droplets).not.toHaveBeenCalled()
    draw(100)
    expect(droplets).toHaveBeenCalled()
    expect(droplets.mock.calls[0]).not.toEqual(first)
    destroy()
    expect(water.destroyed).toBe(true)
  })
})
