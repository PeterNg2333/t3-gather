import { describe, expect, it } from 'vitest'
import { nextProjectile, wheelDirection } from '@/plugins/lobby/shortcut.helper.ts'

describe('Office wheel', () => {
  it('picks only projectiles and wraps at both ends', () => {
    expect(nextProjectile(null, 1)).toBe('fire')
    expect(nextProjectile(null, -1)).toBe('snow')
    expect(nextProjectile('fire', -1)).toBe('snow')
    expect(nextProjectile('snow', 1)).toBe('fire')
    expect(nextProjectile('water', 0)).toBe('water')
  })

  it('uses the dominant axis, ignores no movement and leaves browser zoom alone', () => {
    const wheel = { deltaX: 0, deltaY: 0, ctrlKey: false, metaKey: false }
    expect(wheelDirection(wheel)).toBe(0)
    expect(wheelDirection({ ...wheel, deltaX: -2048, deltaY: 5 })).toBe(-1)
    expect(wheelDirection({ ...wheel, deltaX: -3, deltaY: 2048 })).toBe(1)
    expect(wheelDirection({ ...wheel, deltaY: 1, ctrlKey: true })).toBe(0)
    expect(wheelDirection({ ...wheel, deltaX: -1, metaKey: true })).toBe(0)
  })
})
