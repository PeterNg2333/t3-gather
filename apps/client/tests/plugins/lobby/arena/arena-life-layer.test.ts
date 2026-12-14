import type Phaser from 'phaser'
import { expect, test, vi } from 'vitest'
import { ArenaLifeLayer } from '@/plugins/lobby/arena/arena-life.layer.ts'
import type { LobbyEntity } from '@/engine/types.ts'
import { arenaFrame } from '@/shared/lobby/arena/arena-life.helper.ts'

const makeLayer = () => {
  const ink = {
    clear: vi.fn(),
    destroy: vi.fn(),
    setDepth: vi.fn().mockReturnThis(),
    fillStyle: vi.fn(),
    fillTriangle: vi.fn(),
    fillRect: vi.fn(),
    lineStyle: vi.fn(),
    strokeEllipse: vi.fn(),
  }
  const graphics = vi.fn(() => ink)
  const scene = { add: { graphics } } as unknown as Phaser.Scene
  return { layer: new ArenaLifeLayer(scene, 32), ink, graphics }
}

const actor = (phase: 'down' | 'revive', elapsed: number, reduced = false): LobbyEntity => ({
  id: 'bob',
  label: 'Bob',
  motion: { px: 23, py: 27, facing: 'down', moving: false, frame: 0 },
  spec: { presetId: 'avatar-3' },
  arena: { hp: phase === 'down' ? 0 : 20, maxHp: 20 },
  arenaFrame: arenaFrame({ phase, startedAt: 1000 }, 1000 + elapsed, reduced),
})

test('the landing follows the player and the recovery rings expand once over the same tile', () => {
  const { layer, ink, graphics } = makeLayer()
  layer.update([])
  expect(graphics).not.toHaveBeenCalled()
  layer.update([actor('down', 300)])
  expect(ink.strokeEllipse).toHaveBeenCalledWith(752, 894, expect.any(Number), expect.any(Number))
  expect(ink.fillTriangle).toHaveBeenCalled()
  ink.strokeEllipse.mockClear()
  layer.update([actor('down', 2200)])
  expect(ink.strokeEllipse).not.toHaveBeenCalled()
  layer.update([actor('revive', 150)])
  const firstWidth = ink.strokeEllipse.mock.calls[0][2]
  ink.strokeEllipse.mockClear()
  layer.update([actor('revive', 500)])
  expect(ink.strokeEllipse.mock.calls[0][2]).toBeGreaterThan(firstWidth)
  ink.strokeEllipse.mockClear()
  layer.update([actor('revive', 1100)])
  expect(ink.strokeEllipse).not.toHaveBeenCalled()
  expect(graphics).toHaveBeenCalledOnce()
  layer.destroy()
  expect(ink.destroy).toHaveBeenCalledOnce()
})

test('reduced effects preserve the timer without drawing sparks, including after a live switch', () => {
  const { layer, ink, graphics } = makeLayer()
  const down = actor('down', 1800, true)
  expect(down.arenaFrame?.seconds).toBe(2)
  layer.update([down, actor('revive', 100, true)])
  expect(down.label).toBe('Bob')
  expect(graphics).not.toHaveBeenCalled()
  layer.update([actor('down', 500)])
  ink.fillTriangle.mockClear()
  layer.update([down])
  expect(ink.clear).toHaveBeenCalled()
  expect(ink.fillTriangle).not.toHaveBeenCalled()
  layer.destroy()
})
