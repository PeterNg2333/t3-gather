import { expect, test } from 'vitest'
import { ANIMAL_CATALOG, ANIMAL_IDS } from '@/plugins/games/qq-farm/model/pasture.catalog.ts'
import { PASTURE_ANCHORS } from '@/plugins/games/qq-farm/scene/production-layout.helper.ts'
import { fieldLayout, plotPosition } from '@/plugins/games/qq-farm/scene/field-layout.helper.ts'
import {
  animalPresentation,
  mosquitoPresentation,
  DECORATION_WORLD_LAYOUT,
} from '@/plugins/games/qq-farm/scene/farm-world.helper.ts'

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
    expect(motion.duration).toBeLessThanOrEqual(16)
  }
})

test('animal routes stay bounded inside each enclosure with stable varied pacing', () => {
  const durations = new Set<number>()
  for (const [enclosure, anchors] of Object.entries(PASTURE_ANCHORS)) {
    const speciesInEnclosure = ANIMAL_IDS.filter((id) => ANIMAL_CATALOG[id].enclosure === enclosure)
    anchors.forEach((anchor, index) => {
      const species = speciesInEnclosure[index]
      const motion = animalPresentation(species, `${enclosure}-${index}`, anchor)
      expect(motion).toEqual(animalPresentation(species, `${enclosure}-${index}`, anchor))
      durations.add(motion.duration)
      for (const direction of [-1, 1]) {
        const x = anchor.x + direction * motion.travelX
        expect(x - motion.size / 2).toBeGreaterThan(enclosure === 'pen' ? 70 : 680)
        expect(x + motion.size / 2).toBeLessThan(enclosure === 'pen' ? 625 : 1190)
      }
      expect(anchor.y + motion.travelY - motion.size).toBeGreaterThanOrEqual(272)
      expect(anchor.y).toBeLessThan(492)
    })
  }
  expect(durations.size).toBeGreaterThan(3)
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
    expect(flight.x - flight.travelX - 43).toBeGreaterThan(0)
    expect(flight.x + flight.travelX + 43).toBeLessThan(1280)
    expect(flight.y - flight.travelY - 43).toBeGreaterThan(270)
    expect(flight.y + flight.travelY + 43).toBeLessThan(492)
  }
  expect(timings.size).toBe(3)
})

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
