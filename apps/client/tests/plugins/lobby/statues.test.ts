import { describe, expect, test } from 'vitest'
import { World } from '@/engine/world.ts'
import type { Teammate } from '@/kernel/sdk.ts'
import { officeMap } from '@/plugins/lobby/office.map.ts'
import { statueLooks } from '@/plugins/lobby/statue-layout.helper.ts'
import { LobbyLayoutSchema } from '@/shared/lobby/layout.dto.ts'
import { LobbyStatueSchema, type LobbyStatue } from '@/shared/lobby/statue.dto.ts'

const statue: LobbyStatue = {
  displayName: 'Public name',
  role: 'Contributor',
  avatar: { presetId: 'avatar-1' },
}

describe('public lobby statues', () => {
  test('the default catalog contains only approved public display fields', () => {
    const statues = officeMap().objects?.filter((object) => object.statue)
    expect(statues?.map((object) => object.statue?.displayName)).toEqual([
      'PeterNg2333',
      'mongzy0223',
      'SChiu-project',
    ])
    for (const object of statues ?? []) {
      expect(
        Object.keys(object.statue ?? {})
          .filter((key) => key !== 'memberUid')
          .sort(),
      ).toEqual(['avatar', 'displayName', 'role'])
      expect(object.interaction).toBeUndefined()
    }
    expect(officeMap([]).objects?.some((object) => object.statue)).toBe(false)
  })

  test('all eight statues are solid and preserve access to every walkable tile and portal', () => {
    const layout = LobbyLayoutSchema.parse(officeMap(Array.from({ length: 8 }, () => statue)))
    const world = new World(layout)
    const queue = [world.spawn]
    const visited = new Set<string>()
    for (let index = 0; index < queue.length; index += 1) {
      const point = queue[index]
      const key = `${point.x},${point.y}`
      if (visited.has(key)) continue
      visited.add(key)
      for (const direction of ['up', 'down', 'left', 'right'] as const)
        queue.push(world.step(point, direction))
    }
    for (let y = 0; y < world.height; y += 1)
      for (let x = 0; x < world.width; x += 1)
        expect(visited.has(`${x},${y}`)).toBe(world.isWalkable(x, y))
    for (const object of world.objects.filter((item) => item.statue)) {
      expect(world.isWalkable(object.x, object.y)).toBe(false)
      expect(world.isWalkable(object.x + 1, object.y)).toBe(false)
    }
    for (let x = 1; x < world.width - 1; x += 1)
      expect(world.isWalkable(x, 8), `Main corridor at x=${x}`).toBe(true)
    for (let x = 1; x < world.width - 1; x += 1)
      expect(world.isWalkable(x, 16), `Workshop corridor at x=${x}`).toBe(true)
    for (const point of [...world.spawnPoints, ...world.portals.flatMap((portal) => portal.tiles)])
      expect(visited.has(`${point.x},${point.y}`)).toBe(true)
    expect(layout.objects?.filter((object) => object.statue)).toHaveLength(8)
    expect(() => officeMap(Array.from({ length: 9 }, () => statue))).toThrow('up to 8')
  })

  test('private identity fields are rejected without including their values in errors', () => {
    const entry = { ...statue, email: 'private@example.invalid', uid: 'private-identifier' }
    expect(LobbyStatueSchema.safeParse(entry).success).toBe(false)
    expect(() => officeMap([entry])).toThrow('Invalid public statue at position 1.')
    expect(
      LobbyStatueSchema.safeParse({ ...statue, avatar: { ...statue.avatar, ownerUid: 'private' } })
        .success,
    ).toBe(false)
  })

  test('a statue may follow one member account by a well-formed uid only', () => {
    const memberUid = 'Abcdefghij0123456789KLMNOPqr'
    expect(LobbyStatueSchema.safeParse({ ...statue, memberUid }).success).toBe(true)
    for (const invalid of [
      '',
      'short0123',
      'has space 0123456789abcdef',
      'a/b0123456789abcdefghij',
    ])
      expect(LobbyStatueSchema.safeParse({ ...statue, memberUid: invalid }).success).toBe(false)
    expect(LobbyStatueSchema.safeParse({ ...statue, memberUid: 'a'.repeat(129) }).success).toBe(
      false,
    )
    const [object] =
      officeMap([{ ...statue, memberUid }]).objects?.filter((item) => item.statue) ?? []
    expect(object.statue?.memberUid).toBe(memberUid)
  })

  test('statue looks include only bound members and keep their current appearance', () => {
    const memberUid = 'Abcdefghij0123456789KLMNOPqr'
    const objects = officeMap([statue, { ...statue, memberUid }]).objects ?? []
    const member = (uid: string, presetId: string): Teammate => ({
      uid,
      displayName: uid,
      statusText: '',
      avatar: { presetId, customImageUrl: 'data:image/png;base64,AAAA' },
      appearanceRef: { source: 'official', packageId: 'office', versionId: 'v2' },
      online: false,
      location: null,
      t3Active: false,
      isSelf: false,
    })
    const looks = statueLooks(objects, [
      member(memberUid, 'avatar-4'),
      member('Unbound0123456789abcdefgh', 'avatar-5'),
    ])
    expect([...looks.keys()]).toEqual([memberUid])
    expect(looks.get(memberUid)).toEqual({
      spec: { presetId: 'avatar-4', customImageUrl: 'data:image/png;base64,AAAA' },
      appearanceRef: { source: 'official', packageId: 'office', versionId: 'v2' },
    })
    expect(statueLooks(objects, []).size).toBe(0)
    expect(
      statueLooks(officeMap([statue]).objects ?? [], [member(memberUid, 'avatar-4')]).size,
    ).toBe(0)
  })

  test('names, roles and public image sources have bounded, safe values', () => {
    for (const displayName of ['', '   ', 'a'.repeat(33)])
      expect(LobbyStatueSchema.safeParse({ ...statue, displayName }).success).toBe(false)
    expect(LobbyStatueSchema.safeParse({ ...statue, displayName: 'a'.repeat(32) }).success).toBe(
      true,
    )
    expect(LobbyStatueSchema.safeParse({ ...statue, role: 'Admin' }).success).toBe(false)
    for (const imageUrl of [
      'javascript:alert(1)',
      '//example.invalid/avatar.png',
      'https://example.invalid/private.png',
      '/avatar.png?uid=private',
      '/avatar.svg',
    ])
      expect(
        LobbyStatueSchema.safeParse({ ...statue, avatar: { presetId: 'default', imageUrl } })
          .success,
      ).toBe(false)
    for (const imageUrl of ['/assets/public-avatar.png', 'data:image/png;base64,AAAA'])
      expect(
        LobbyStatueSchema.safeParse({ ...statue, avatar: { presetId: 'default', imageUrl } })
          .success,
      ).toBe(true)
  })
})
