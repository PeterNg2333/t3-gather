import type Phaser from 'phaser'
import { afterEach, expect, test, vi } from 'vitest'
import type { FarmUiSnapshot } from '@/plugins/games/qq-farm/channel.types.ts'
import { FarmFieldView } from '@/plugins/games/qq-farm/scene/field-view.ts'
import { playFarmEffect } from '@/plugins/games/qq-farm/scene/action-effects.ts'
import { renderFarmPlot } from '@/plugins/games/qq-farm/scene/plot-view.ts'
import { changeFarm } from '@/plugins/games/qq-farm/actions/farm.service.ts'
import { computeReadyAt } from '@/plugins/games/qq-farm/model/growth.helper.ts'
import { alice, bob, BASE_TIME, seedRoomWithPlayers } from './farm.fixture.ts'

vi.mock('phaser', () => ({
  default: {
    Math: {
      Clamp: (value: number, min: number, max: number) => Math.min(max, Math.max(min, value)),
    },
  },
}))
vi.mock('@/plugins/games/qq-farm/scene/plot-view.ts', () => ({ renderFarmPlot: vi.fn() }))
vi.mock('@/plugins/games/qq-farm/scene/action-effects.ts', () => ({ playFarmEffect: vi.fn() }))

const fakeContainer = () => {
  const container = {
    x: 0,
    y: 0,
    scaleX: 1,
    setPosition: vi.fn(),
    setScale: vi.fn(),
    setDepth: vi.fn(),
    removeAll: vi.fn(),
    sort: vi.fn(),
    destroy: vi.fn(),
  }
  container.setPosition.mockImplementation((x: number, y: number) => {
    Object.assign(container, { x, y })
    return container
  })
  container.setScale.mockImplementation((scaleX: number) => {
    container.scaleX = scaleX
    return container
  })
  container.setDepth.mockReturnValue(container)
  return container
}

const setup = () => {
  vi.clearAllMocks()
  vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) })
  const field = fakeContainer()
  const effects = fakeContainer()
  const containers = [field, effects]
  const terrain = { setOrigin: vi.fn(), setDisplaySize: vi.fn() }
  terrain.setOrigin.mockReturnValue(terrain)
  const scale = { width: 390, height: 700 }
  const scene = {
    scale,
    add: { image: () => terrain, container: () => containers.shift() },
  } as unknown as Phaser.Scene
  const rendered = new Map<number, ReturnType<typeof fakeContainer>>()
  vi.mocked(renderFarmPlot).mockImplementation((_scene, _layer, plot) => {
    const container = fakeContainer()
    rendered.set(plot.index, container)
    return container as unknown as Phaser.GameObjects.Container
  })
  const snapshot: FarmUiSnapshot = {
    locale: 'en',
    roomState: seedRoomWithPlayers(alice, bob),
    farmSeats: { alice: 0, bob: 1 },
    findingFriend: false,
    ownerId: alice.uid,
    selectedTool: 'smart',
    selectedSeed: 'radish',
    busy: false,
    statusMessage: '',
    statusTone: 'info',
    ready: true,
    fieldReady: true,
    entryReady: true,
    entrySummary: null,
  }
  const view = new FarmFieldView(scene, alice.uid, (asset) => asset, vi.fn())
  return { view, snapshot, field, effects, terrain, scale, rendered }
}

afterEach(() => vi.unstubAllGlobals())

test('a throttled frame cannot leave an old shovel on the field', () => {
  const { view, snapshot, effects } = setup()
  const clock = vi.spyOn(performance, 'now')
  try {
    clock.mockReturnValue(100)
    view.render(snapshot, BASE_TIME)
    view.showFeedback({ type: 'plow', plotIndex: 0 }, { tone: 'success', message: '' })
    effects.removeAll.mockClear()
    clock.mockReturnValue(600)
    view.tick(BASE_TIME + 500)
    expect(effects.removeAll).not.toHaveBeenCalled()
    clock.mockReturnValue(3100)
    view.tick(BASE_TIME + 3000)
    expect(effects.removeAll).toHaveBeenCalledWith(true)
  } finally {
    clock.mockRestore()
  }
})

test('each harvested plot animates its own reward and changing farms clears the batch', () => {
  const { view, snapshot, effects } = setup()
  view.render(snapshot, BASE_TIME)
  const harvests = [
    { plotIndex: 0, cropId: 'radish', quantity: 8 },
    { plotIndex: 2, cropId: 'carrot', quantity: 13 },
  ] as const
  view.showFeedback({ type: 'harvest-all' }, { tone: 'success', message: '', harvests })
  const calls = vi.mocked(playFarmEffect).mock.calls
  expect(calls).toHaveLength(2)
  harvests.forEach(({ plotIndex, cropId, quantity }, order) => {
    expect(calls[order][2]).toEqual({ type: 'harvest', plotIndex })
    expect(calls[order][4]).toMatchObject({ crop: cropId, harvest: { order, quantity } })
  })
  view.showFeedback({ type: 'harvest-all' }, { tone: 'error', message: '', harvests })
  effects.removeAll.mockClear()
  view.render({ ...snapshot, ownerId: bob.uid }, BASE_TIME)
  expect(effects.removeAll).toHaveBeenCalledWith(true)
  view.showFeedback({ type: 'harvest-all' }, { tone: 'success', message: '', harvests })
  expect(calls).toHaveLength(2)
})

test('idle ticks reuse all plot objects and changing one plot only replaces that plot', () => {
  const fake = setup()
  fake.view.render(fake.snapshot, BASE_TIME)
  const count = vi.mocked(renderFarmPlot).mock.calls.length
  const original = new Map(fake.rendered)
  for (let second = 1; second <= 120; second++) fake.view.tick(BASE_TIME + second * 1000)
  expect(renderFarmPlot).toHaveBeenCalledTimes(count)
  fake.snapshot.roomState!.players.alice.plots[1].soil = 'black'
  fake.view.render(fake.snapshot, BASE_TIME + 120_000)
  expect(renderFarmPlot).toHaveBeenCalledTimes(count + 1)
  expect(original.get(1)!.destroy).toHaveBeenCalledOnce()
  expect(fake.rendered.get(0)).toBe(original.get(0))
  expect(original.get(0)!.destroy).not.toHaveBeenCalled()
  expect(fake.field.removeAll).not.toHaveBeenCalled()
})

test('selection replaces only its two markers and resizing repositions existing plots', () => {
  const fake = setup()
  fake.view.render(fake.snapshot, BASE_TIME)
  const count = vi.mocked(renderFarmPlot).mock.calls.length
  fake.view.moveSelection(1, BASE_TIME)
  expect(renderFarmPlot).toHaveBeenCalledTimes(count + 2)
  const first = fake.rendered.get(0)!
  for (const [width, height] of [
    [1440, 900],
    [900, 500],
    [640, 480],
    [390, 320],
  ]) {
    Object.assign(fake.scale, { width, height })
    fake.view.render(fake.snapshot, BASE_TIME)
    expect(fake.rendered.get(0)).toBe(first)
    expect(fake.terrain.setDisplaySize).toHaveBeenLastCalledWith(width, height)
  }
  expect(renderFarmPlot).toHaveBeenCalledTimes(count + 2)
  expect(first.setPosition).toHaveBeenCalledTimes(4)
})

test('growth still updates at maturity and empty snapshots remove stale plot views', () => {
  const fake = setup()
  fake.snapshot.roomState = changeFarm(
    fake.snapshot.roomState,
    { type: 'plant', plotIndex: 0, cropId: 'radish' },
    { player: alice, now: BASE_TIME },
  )
  fake.view.render(fake.snapshot, BASE_TIME)
  const first = fake.rendered.get(0)!
  const readyAt = computeReadyAt(fake.snapshot.roomState.players.alice.plots[0])
  fake.view.tick(readyAt)
  expect(first.destroy).toHaveBeenCalledOnce()
  expect(fake.rendered.get(0)).not.toBe(first)
  fake.view.render({ ...fake.snapshot, roomState: null }, readyAt)
  expect(fake.field.removeAll).toHaveBeenCalledWith(true)
})

test('all plots, land expansion, and owner changes keep the correct visible objects', () => {
  const fake = setup()
  fake.view.render(fake.snapshot, BASE_TIME)
  const original = new Map(fake.rendered)
  const farm = fake.snapshot.roomState!.players.alice
  for (const plot of farm.plots) plot.unlocked = true
  fake.view.render(fake.snapshot, BASE_TIME)
  expect(fake.rendered.size).toBe(farm.plots.length)
  expect(fake.rendered.get(0)).toBe(original.get(0))
  const all = new Map(fake.rendered)
  fake.view.render({ ...fake.snapshot, ownerId: bob.uid }, BASE_TIME)
  for (const view of all.values()) expect(view.destroy).toHaveBeenCalledOnce()
})
