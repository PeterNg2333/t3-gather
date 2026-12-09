import { afterEach, expect, test, vi } from 'vitest'
import {
  readVisitScene,
  rememberVisitScene,
} from '@/plugins/games/qq-farm/overlay/visit-scene.helper.ts'

afterEach(() => vi.unstubAllGlobals())

test('visits retain only the selected scene for the same viewer, room and target', () => {
  const values = new Map<string, string>()
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  })
  for (const scene of ['pasture', 'workshop'] as const) {
    rememberVisitScene('alice', 'team-farm', 'bob', scene)
    expect(readVisitScene('alice', 'team-farm', 'bob')).toBe(scene)
    expect(readVisitScene('alice', 'team-farm', 'bob')).toBe(scene)
    expect(readVisitScene('alice', 'other-room', 'bob')).toBeNull()
    expect(readVisitScene('carol', 'team-farm', 'bob')).toBeNull()
    expect(readVisitScene('alice', 'team-farm', 'carol')).toBeNull()
    rememberVisitScene('alice', 'team-farm', 'bob', null)
    expect(readVisitScene('alice', 'team-farm', 'bob')).toBeNull()
  }
  rememberVisitScene('alice', 'team-farm', 'bob', 'pasture')
  rememberVisitScene('alice', 'team-farm', 'bob', 'friends')
  expect(readVisitScene('alice', 'team-farm', 'bob')).toBeNull()
  for (const value of ['{', 'null', '{"ownerId":"bob","scene":"log"}']) {
    vi.stubGlobal('sessionStorage', { getItem: () => value })
    expect(readVisitScene('alice', 'team-farm', 'bob')).toBeNull()
  }
})

test('denied browser storage does not stop navigation', () => {
  const denied = () => {
    throw new Error('Storage denied')
  }
  vi.stubGlobal('sessionStorage', { getItem: denied, setItem: denied, removeItem: denied })
  expect(() => rememberVisitScene('alice', 'team-farm', 'bob', 'pasture')).not.toThrow()
  expect(readVisitScene('alice', 'team-farm', 'bob')).toBeNull()
})
