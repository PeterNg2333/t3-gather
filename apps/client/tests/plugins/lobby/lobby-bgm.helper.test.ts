import { describe, expect, test } from 'vitest'
import { LOBBY_BGM_CONFIG } from '@/plugins/lobby/lobby-bgm.catalog.ts'
import { buildLobbyBgmEmbedUrl, calculateLobbyBgmVolume } from '@/plugins/lobby/lobby-bgm.helper.ts'

describe('lobby proximity BGM helper', () => {
  test('returns full volume inside the hall inner radius and zero outside outer radius', () => {
    expect(calculateLobbyBgmVolume(null)).toBe(0)
    expect(calculateLobbyBgmVolume({ x: 23, y: 15 })).toBe(LOBBY_BGM_CONFIG.maxVolume)
    expect(calculateLobbyBgmVolume({ x: 23, y: 10 })).toBe(LOBBY_BGM_CONFIG.maxVolume)
    expect(calculateLobbyBgmVolume({ x: 2, y: 35 })).toBe(0)
    expect(calculateLobbyBgmVolume({ x: 50, y: 30 })).toBe(0)
  })

  test('fades smoothly as the player walks away from the hall', () => {
    const near = calculateLobbyBgmVolume({ x: 23.5, y: 24.5 })
    const mid = calculateLobbyBgmVolume({ x: 23.5, y: 28.5 })
    const far = calculateLobbyBgmVolume({ x: 23.5, y: 32.5 })
    expect(near).toBeGreaterThan(mid)
    expect(mid).toBeGreaterThan(far)
    expect(far).toBeGreaterThan(0)
    expect(near).toBeLessThan(LOBBY_BGM_CONFIG.maxVolume)
  })

  test('builds a looping privacy-enhanced YouTube embed URL with origin', () => {
    const url = buildLobbyBgmEmbedUrl('b4SRZurGg1c', 'https://gather.example.com')
    expect(url).toContain('https://www.youtube-nocookie.com/embed/b4SRZurGg1c?')
    expect(url).toContain('loop=1')
    expect(url).toContain('playlist=b4SRZurGg1c')
    expect(url).toContain('enablejsapi=1')
    expect(url).toContain('origin=https%3A%2F%2Fgather.example.com')
  })
})
