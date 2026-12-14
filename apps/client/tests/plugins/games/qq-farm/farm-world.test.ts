import { expect, test } from 'vitest'
import { farmCanvasLayout } from '@/plugins/games/qq-farm/scene/canvas-layout.helper.ts'
import { ANIMAL_CATALOG, ANIMAL_IDS } from '@/plugins/games/qq-farm/model/pasture.catalog.ts'
import {
  PASTURE_ANCHORS,
  PASTURE_FLOOR,
  PASTURE_CAT,
} from '@/plugins/games/qq-farm/scene/production-layout.catalog.ts'
import {
  pastureAnchor,
  pastureLayout,
} from '@/plugins/games/qq-farm/scene/production-layout.helper.ts'
import { fieldLayout, plotPosition } from '@/plugins/games/qq-farm/scene/field-layout.helper.ts'
import { animalAnimation } from '@/plugins/games/qq-farm/scene/animal-animation.helper.ts'
import {
  animalPresentation,
  mosquitoPresentation,
  poopPresentation,
  DECORATION_WORLD_LAYOUT,
} from '@/plugins/games/qq-farm/scene/farm-world.helper.ts'
import { stockOf } from './farm-overhaul.fixture.ts'
import { populatedRoom } from './farm-ui.fixture.ts'

test('full pasture routes leave each animal centre reachable even at opposite walking extremes', () => {
  const stock = stockOf(populatedRoom()).animals
  for (const width of [235, 305, 555, 1280]) {
    const size = { width, height: (width * 9) / 16 }
    const layout = pastureLayout(stock, size)
    const actors = [...layout.pen, ...layout.nest]
    expect(actors).toHaveLength(12)
    const halfHeight = farmCanvasLayout(size.width, size.height).compact ? 24 : 30
    for (let index = 0; index < 3; index++) {
      const flight = mosquitoPresentation(index, layout.lift, layout.span)
      expect(((flight.y - flight.travelY) * width) / 1280).toBeGreaterThan(36)
      expect(
        ((Math.min(flight.x, 1280 - flight.x) - flight.travelX) * width) / 1280,
      ).toBeGreaterThan(52)
      const pile = poopPresentation(index, layout.lift, layout.span)
      const lowestFlight = flight.y + flight.travelY + halfHeight
      expect(lowestFlight).toBeLessThan(layout.cat.y - PASTURE_CAT.size / 2)
      for (const { anchor, motion } of layout.nest) {
        expect(lowestFlight).toBeLessThan(anchor.y + motion.travelY - 50)
        expect(pile.y - halfHeight).toBeGreaterThan(anchor.y - 50)
      }
      for (const { anchor, motion } of layout.pen)
        expect(pile.y + halfHeight).toBeLessThan(anchor.y + motion.travelY - 50)
    }
    for (const { animal, anchor, motion } of actors) {
      const left = anchor.x - Math.abs(motion.travelX)
      const right = anchor.x + Math.abs(motion.travelX)
      const top = anchor.y + motion.travelY - 50
      const bottom = anchor.y - 50
      expect((Math.min(left, 1280 - right) * width) / 1280).toBeGreaterThanOrEqual(52)
      expect((top * width) / 1280).toBeGreaterThan(36)
      expect(((720 - bottom) * width) / 1280).toBeGreaterThan(54)
      for (const other of actors) {
        if (animal.id === other.animal.id) continue
        const dx =
          Math.abs(anchor.x - other.anchor.x) -
          Math.abs(motion.travelX) -
          Math.abs(other.motion.travelX)
        const dy = Math.max(
          top - (other.anchor.y - 50),
          other.anchor.y + other.motion.travelY - 50 - bottom,
        )
        expect(
          dx > 44 || dy > 50,
          `${animal.species} and ${other.animal.species} at ${width}`,
        ).toBe(true)
      }
    }
  }
})

test('a small herd keeps its roaming space and an empty pasture keeps the cat', () => {
  const stock = stockOf(populatedRoom()).animals
  const empty = pastureLayout([], { width: 0, height: 0 })
  expect(empty.pen).toEqual([])
  expect(empty.nest).toEqual([])
  expect(Number.isFinite(empty.cat.x)).toBe(true)
  const single = pastureLayout(stock.slice(0, 1))
  const full = pastureLayout(stock)
  expect(Math.abs(single.nest[0].motion.travelX)).toBeGreaterThan(
    Math.abs(full.nest[0].motion.travelX),
  )
})

test('short routes still show the cow walking from every point in the cycle', () => {
  const stock = stockOf(populatedRoom()).animals.map((animal) => ({
    ...animal,
    id: `visual-${animal.species}`,
  }))
  const width = 305
  const { pen } = pastureLayout(stock, { width, height: (width * 9) / 16 })
  const { motion } = pen.find(({ animal }) => animal.species === 'cow')!
  for (let start = 0; start < motion.duration * 1000; start += 100) {
    const initial = animalAnimation(motion, start)
    let distance = 0
    for (let elapsed = 250; elapsed <= 12_000; elapsed += 250) {
      const point = animalAnimation(motion, start + elapsed)
      distance = Math.max(distance, Math.hypot(point.x - initial.x, point.y - initial.y))
    }
    expect((distance * width) / 1280).toBeGreaterThan(10)
  }
})

test('the farm cat stands fully inside the shared pasture at a small pet scale', () => {
  expect(PASTURE_CAT.x - PASTURE_CAT.size / 2).toBeGreaterThanOrEqual(PASTURE_FLOOR.left)
  expect(PASTURE_CAT.x + PASTURE_CAT.size / 2).toBeLessThanOrEqual(PASTURE_FLOOR.right)
  expect(PASTURE_CAT.y - PASTURE_CAT.size).toBeGreaterThanOrEqual(PASTURE_FLOOR.top)
  expect(PASTURE_CAT.y).toBeLessThanOrEqual(PASTURE_FLOOR.bottom)
  expect(PASTURE_CAT.size).toBeLessThan(animalPresentation('cow', 'cow', PASTURE_CAT).size * 0.8)
})

test('small pasture species remain visibly smaller than livestock at the same depth', () => {
  const anchor = { x: 350, y: 480 }
  const cow = animalPresentation('cow', 'cow', anchor)
  for (const species of ['chicken', 'rabbit', 'duck'] as const) {
    expect(animalPresentation(species, species, anchor).size).toBeLessThan(cow.size * 0.65)
  }
})

test('pasture traversals remain clearly visible in a 390 pixel compact canvas', () => {
  for (const species of ANIMAL_IDS) {
    const motion = animalPresentation(species, species, { x: 350, y: 480 })
    expect((Math.abs(motion.travelX) * 2 * 390) / 1280).toBeGreaterThanOrEqual(24)
    expect(motion.duration).toBeLessThanOrEqual(26)
  }
})

test('both animal groups share one floor and routes keep complete bodies inside its fence', () => {
  const durations = new Set<number>()
  for (const [enclosure, anchors] of Object.entries(PASTURE_ANCHORS)) {
    const speciesInEnclosure = ANIMAL_IDS.filter((id) => ANIMAL_CATALOG[id].enclosure === enclosure)
    anchors.forEach((anchor, index) => {
      const species = speciesInEnclosure[index % speciesInEnclosure.length]
      const motion = animalPresentation(species, `${enclosure}-${index}`, anchor)
      expect(motion).toEqual(animalPresentation(species, `${enclosure}-${index}`, anchor))
      durations.add(motion.duration)
      for (const direction of [-1, 1]) {
        const x = anchor.x + direction * motion.travelX
        expect(x - motion.size / 2).toBeGreaterThanOrEqual(PASTURE_FLOOR.left)
        expect(x + motion.size / 2).toBeLessThanOrEqual(PASTURE_FLOOR.right)
      }
      expect(anchor.y + motion.travelY - motion.size).toBeGreaterThanOrEqual(PASTURE_FLOOR.top)
      expect(anchor.y).toBeLessThanOrEqual(PASTURE_FLOOR.bottom)
    })
  }
  expect(durations.size).toBeGreaterThan(3)
  for (const anchors of Object.values(PASTURE_ANCHORS)) {
    expect(anchors.some((point) => point.x < 640)).toBe(true)
    expect(anchors.some((point) => point.x > 640)).toBe(true)
  }
  expect(pastureAnchor('pen', 6)).toEqual(PASTURE_ANCHORS.pen[0])
})

test('flying insects have visible routes clear of enclosure headers and the trough', () => {
  const timings = new Set<number>()
  for (let index = 0; index < 3; index++) {
    const flight = mosquitoPresentation(index)
    expect(flight).toEqual(mosquitoPresentation(index))
    timings.add(flight.duration)
    expect((flight.travelX * 2 * 390) / 1280).toBeGreaterThan(20)
    expect((flight.travelX * 2 * 390) / 1280).toBeLessThan(28)
    expect(flight.duration).toBeLessThanOrEqual(5.5)
    expect(flight.x - flight.travelX - 43).toBeGreaterThan(PASTURE_FLOOR.left)
    expect(flight.x + flight.travelX + 43).toBeLessThan(PASTURE_FLOOR.right)
    expect(flight.y - flight.travelY - 43).toBeGreaterThan(88)
    expect(flight.y + flight.travelY).toBeLessThan(PASTURE_FLOOR.top)
    for (const left of [330, 790]) {
      expect(
        flight.x + flight.travelX + 43 < left || flight.x - flight.travelX - 43 > left + 144,
      ).toBe(true)
    }
    const poop = poopPresentation(index)
    expect(poop.x - 43).toBeGreaterThan(PASTURE_FLOOR.left)
    expect(poop.x + 43).toBeLessThan(PASTURE_FLOOR.right)
    expect(poop.y - 43).toBeGreaterThan(PASTURE_FLOOR.top)
    expect(poop.y + 43).toBeLessThan(PASTURE_FLOOR.bottom)
  }
  expect(timings.size).toBe(3)
})

test('every animal home and the cat keep their click points clear in a full shared pasture', () => {
  const targets = [
    ...Object.values(PASTURE_ANCHORS)
      .flat()
      .map((home) => ({ ...home, width: 130, height: 128 })),
    { x: PASTURE_CAT.x, y: PASTURE_CAT.y, width: PASTURE_CAT.size, height: PASTURE_CAT.size },
  ]
  for (const target of targets) {
    const click = { x: target.x, y: target.y - target.height / 2 }
    const covering = targets.filter(
      (other) =>
        other !== target &&
        other.y >= target.y &&
        Math.abs(other.x - click.x) < other.width / 2 &&
        click.y >= other.y - other.height,
    )
    expect(covering, `${target.x}:${target.y}`).toEqual([])
  }
})

test.each(ANIMAL_IDS)(
  '%s remains fully inside the shared fence at every available anchor',
  (species) => {
    for (const anchor of PASTURE_ANCHORS[ANIMAL_CATALOG[species].enclosure]) {
      const motion = animalPresentation(species, species, anchor)
      for (let step = 0; step <= 32; step++) {
        const pose = animalAnimation(motion, (motion.duration * 1000 * step) / 32)
        expect(anchor.x + pose.x - motion.size / 2).toBeGreaterThanOrEqual(PASTURE_FLOOR.left)
        expect(anchor.x + pose.x + motion.size / 2).toBeLessThanOrEqual(PASTURE_FLOOR.right)
        expect(anchor.y + pose.y - motion.size).toBeGreaterThanOrEqual(PASTURE_FLOOR.top)
        expect(anchor.y + pose.y).toBeLessThanOrEqual(PASTURE_FLOOR.bottom)
      }
    }
  },
)

test('functional decorations have individual world footprints outside the planting area', () => {
  expect(DECORATION_WORLD_LAYOUT.windmill.height).toBeGreaterThanOrEqual(220)
  expect(DECORATION_WORLD_LAYOUT.windmill.width).toBeGreaterThanOrEqual(220)
  const positions = new Set<string>()
  const field = fieldLayout(1280, 720)
  for (const placement of Object.values(DECORATION_WORLD_LAYOUT)) {
    positions.add(`${placement.x}:${placement.y}`)
    expect(placement.x - placement.width / 2).toBeGreaterThanOrEqual(0)
    expect(placement.x + placement.width / 2).toBeLessThanOrEqual(1280)
    expect(placement.y - placement.height).toBeGreaterThanOrEqual(0)
    expect(placement.y).toBeLessThanOrEqual(720)
    for (let index = 0; index < 18; index++) {
      const point = plotPosition(index, field)
      const distance =
        Math.abs(placement.x - field.x - point.x * field.scale) / (64 * field.scale) +
        Math.abs(placement.y - field.y - point.y * field.scale) / (32 * field.scale)
      expect(distance).toBeGreaterThan(1)
    }
  }
  expect(positions.size).toBe(6)
})
