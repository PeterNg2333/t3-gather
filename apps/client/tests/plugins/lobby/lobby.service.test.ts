import { describe, expect, test, vi } from 'vitest'
import { member } from '@tests/kernel/host/session.fixture.ts'
import { INTERACTIVE_LAYOUT, setup } from './lobby.fixture.ts'
import type { ReceiveDocs } from '@/kernel/sdk.ts'
import type { AssetLibraryDoc } from '@/shared/data/asset-library.dto.ts'
import type { InteractionSession } from '@/shared/lobby/object-interaction.dto.ts'

describe('lobby service', () => {
  test('an empty binding snapshot does not replace the live world', () => {
    const { fake, kernel, lobby } = setup(INTERACTIVE_LAYOUT, INTERACTIVE_LAYOUT)
    let receiveBindings!: ReceiveDocs<'objectPresetBindings'>
    fake.data.watchQuery.mockImplementation((query, receive) => {
      if (query.collection === 'objectPresetBindings') receiveBindings = receive
      return vi.fn()
    })
    kernel.host.setSkin('alternate')
    const world = lobby.world
    const revision = lobby.get().layoutRevision
    receiveBindings([])
    expect(lobby.world).toBe(world)
    expect(lobby.get().layoutRevision).toBe(revision)
    lobby.dispose()
    kernel.dispose()
  })

  test('a horse speeds up keyboard and click movement and clears on dismount', () => {
    const { lobby, kernel, publishPosition } = setup(INTERACTIVE_LAYOUT)
    const walking = setup(INTERACTIVE_LAYOUT)
    lobby.toggleMount()
    lobby.update(120, 'right')
    walking.lobby.update(120, 'right')
    expect(lobby.get().motion?.px).toBeGreaterThan(walking.lobby.get().motion!.px)
    expect(publishPosition).toHaveBeenLastCalledWith(expect.objectContaining({ mount: 'horse' }))

    lobby.click({ x: 4, y: 1 })
    walking.lobby.click({ x: 4, y: 1 })
    lobby.update(240, null)
    walking.lobby.update(240, null)
    expect(lobby.get().motion?.px).toBeGreaterThan(walking.lobby.get().motion!.px)
    lobby.toggleMount()
    lobby.update(150, null)
    expect(publishPosition.mock.lastCall?.[0]).not.toHaveProperty('mount')
    expect(lobby.get().entities.find((entity) => entity.isSelf)?.motion.mount).toBeUndefined()
    lobby.dispose()
    walking.lobby.dispose()
    kernel.dispose()
    walking.kernel.dispose()
  })

  test('teammates switch between mounted and ordinary position samples', () => {
    const { lobby, kernel, fake, position } = setup(INTERACTIVE_LAYOUT)
    fake.setMembers([{ id: 'bob', data: member('Bob') }])
    fake.setRoster({
      bob: {
        uid: 'bob',
        online: true,
        sessionCount: 1,
        location: { area: 'lobby' },
        lastSeen: 1000,
      },
    })
    const sample = { x: 2, y: 2, f: 'up', m: false, t: 1000 } as const
    const bob = () => lobby.get().entities.find((entity) => entity.id === 'bob')
    position('bob', sample)
    lobby.update(16, null)
    expect(bob()?.motion).toMatchObject({ px: 2, py: 2 })
    expect(bob()?.motion.mount).toBeUndefined()
    position('bob', { ...sample, mount: 'horse', t: 1001 })
    lobby.update(16, null)
    expect(bob()?.motion.mount).toBe('horse')
    position('bob', { ...sample, t: 1002 })
    lobby.update(16, null)
    expect(bob()?.motion.mount).toBeUndefined()
    position('bob', null)
    lobby.update(16, null)
    expect(bob()).toBeUndefined()
    lobby.dispose()
    kernel.dispose()
  })

  test('claims a registered chair before walking and leaves the losing visitor in place', async () => {
    const layout = {
      ...INTERACTIVE_LAYOUT,
      objects: [
        {
          id: 'chair-1',
          asset: 'chair',
          x: 3,
          y: 1,
          w: 1,
          h: 1,
          interaction: { kind: 'seat' as const, label: 'Chair' },
        },
      ],
    }
    const { lobby, kernel, fake } = setup(layout, layout)
    const binding = {
      skinId: 'alternate',
      objectId: 'chair-1',
      presetId: 'seat',
      versionId: 'v1',
      expectedTemplate: 'seat' as const,
      footprint: { w: 1, h: 1 },
    }
    fake.data.watchQuery.mockImplementation((query, receive) => {
      if (query.collection === 'objectPresetBindings') receive([{ id: 'chair-1', data: binding }])
      return vi.fn()
    })
    kernel.host.setSkin('alternate')
    let finishClaim!: (value: InteractionSession | null) => void
    const firstClaim = new Promise<InteractionSession | null>((resolve) => {
      finishClaim = resolve
    })
    const claimInteraction = vi.fn(() => firstClaim)
    Object.assign(fake.presence, {
      claimInteraction,
      releaseInteraction: vi.fn(async () => {}),
    })
    lobby.update(16, null)
    const start = lobby.get().motion
    lobby.click({ x: 8, y: 1 })
    expect(lobby.get().routeTarget).toEqual({ x: 8, y: 1 })
    lobby.click({ x: 3, y: 1 })
    expect(claimInteraction).toHaveBeenCalledTimes(1)
    expect(lobby.get().routeTarget).toBeNull()
    lobby.update(500, null)
    expect(lobby.get().motion).toMatchObject({ px: start?.px, py: start?.py })
    finishClaim(null)
    await vi.waitFor(() => expect(lobby.get().interaction).toBe('Already in use.'))
    const lease: InteractionSession = {
      sessionId: 'lease-1',
      actorUid: 'alice',
      objectId: 'chair-1',
      anchorId: 'sit',
      presetId: 'seat',
      versionId: 'v1',
      phaseId: 'approach',
      phaseRevision: 0,
      phaseStartedAt: 1_000,
      leaseExpiresAt: 13_000,
    }
    claimInteraction.mockResolvedValue(lease)
    lobby.click({ x: 3, y: 1 })
    await vi.waitFor(() => expect(lobby.get().routeTarget).toEqual({ x: 3, y: 1 }))
    lobby.dispose()
    kernel.dispose()
  })

  test('applies Creator collision and approach geometry without changing old bindings', async () => {
    const layout = {
      ...INTERACTIVE_LAYOUT,
      objects: [
        {
          id: 'chair-geometry',
          asset: 'chair',
          x: 3,
          y: 2,
          w: 1,
          h: 1,
          interaction: { kind: 'seat' as const, label: 'Chair' },
        },
      ],
    }
    const { lobby, kernel, fake } = setup(layout, layout)
    const binding = {
      skinId: 'alternate',
      objectId: 'chair-geometry',
      presetId: 'seat',
      versionId: 'v1',
      expectedTemplate: 'seat' as const,
      footprint: { w: 1, h: 1 },
      geometry: {
        hitArea: { x: 0, y: 0, w: 0.4, h: 0.4 },
        collisionArea: { x: 0, y: 0, w: 1, h: 1 },
        approachTile: { x: 0, y: 1 },
        posePoint: { x: 0.5, y: 0.8 },
        facing: 'left' as const,
      },
    }
    fake.data.watchQuery.mockImplementation((query, receive) => {
      if (query.collection === 'objectPresetBindings')
        receive([{ id: binding.objectId, data: binding }])
      return vi.fn()
    })
    const claim = vi.fn(async () => ({
      sessionId: 'lease-geometry',
      actorUid: 'alice',
      objectId: binding.objectId,
      anchorId: 'sit',
      presetId: 'seat',
      versionId: 'v1',
      phaseId: 'approach',
      phaseRevision: 0,
      phaseStartedAt: 1_000,
      leaseExpiresAt: 13_000,
    }))
    const advance = vi.fn(async (_skinId: string, lease: InteractionSession, phaseId: string) => ({
      ...lease,
      phaseId,
      phaseRevision: lease.phaseRevision + 1,
    }))
    Object.assign(fake.presence, {
      claimInteraction: claim,
      advanceInteraction: advance,
      releaseInteraction: vi.fn(async () => {}),
    })
    kernel.host.setSkin('alternate')
    expect(lobby.world.isWalkable(3, 2)).toBe(false)
    expect(lobby.world.isWalkable(3, 3)).toBe(true)
    expect(lobby.validateBindingDraft(binding)).toEqual([])
    expect(
      lobby.validateBindingDraft({
        ...binding,
        geometry: { ...binding.geometry, approachTile: { x: 0, y: 0 } },
      }),
    ).toContain('Approach tile is blocked or outside the scene.')
    lobby.click({ x: 3.4, y: 2.4 })
    expect(lobby.get().interaction).toBe('Outside the interaction area.')
    expect(claim).not.toHaveBeenCalled()
    lobby.click({ x: 2.6, y: 1.6 })
    await vi.waitFor(() => expect(lobby.get().routeTarget).toEqual({ x: 3, y: 3 }))
    expect(claim).toHaveBeenCalledTimes(1)
    lobby.update(1000, null)
    await vi.waitFor(() =>
      expect(advance).toHaveBeenCalledWith('alternate', expect.anything(), 'sit', true),
    )
    lobby.update(16, null)
    expect(lobby.get().motion).toMatchObject({ px: 3, py: 2.3, facing: 'left' })
    kernel.host.toggleSidebar('people')
    lobby.update(16, null)
    expect(lobby.get().motion).toMatchObject({ px: 3, py: 2.3, facing: 'left' })
    kernel.host.toggleSidebar('people')
    lobby.dispose()
    kernel.dispose()
  })

  test('unrelated library uploads preserve movement while deleting referenced artwork restores the scene', () => {
    const { fake, kernel, lobby } = setup(INTERACTIVE_LAYOUT, INTERACTIVE_LAYOUT)
    let receiveObjects!: ReceiveDocs<'sceneObjects'>
    let receiveLibrary!: (library: AssetLibraryDoc | null) => void
    fake.data.watchQuery.mockImplementation((query, receive) => {
      if (query.collection === 'sceneObjects') receiveObjects = receive
      return vi.fn()
    })
    Object.assign(fake.data, {
      watchDoc: (_ref: unknown, receive: typeof receiveLibrary) => {
        receiveLibrary = receive
        return () => {}
      },
    })
    kernel.host.setSkin('alternate')
    const furniture = {
      id: 'chair-art',
      name: 'Chair',
      kind: 'furniture' as const,
      imageUrl: 'data:image/png;base64,YQ==',
    }
    const portrait = {
      id: 'new-portrait',
      name: 'Portrait',
      kind: 'avatar' as const,
      imageUrl: 'data:image/png;base64,Yg==',
    }
    receiveObjects([
      {
        id: 'chair',
        data: {
          skinId: 'alternate',
          targetId: 'seat',
          name: 'Chair cover',
          assetOwnerId: 'bob',
          assetId: furniture.id,
          x: 5,
          y: 2,
          w: 2,
          h: 1,
          template: 'seat',
          enabled: true,
          updatedBy: 'bob',
          updatedAt: 1,
        },
      },
    ])
    receiveLibrary({ slots: { '0': furniture }, updatedAt: 1 })
    expect(lobby.world.objects.find((object) => object.id === 'seat')?.imageUrl).toBe(
      furniture.imageUrl,
    )
    lobby.click({ x: 8, y: 1 })
    const revision = lobby.get().layoutRevision
    receiveLibrary({ slots: { '0': furniture, '1': portrait }, updatedAt: 2 })
    expect(lobby.get().layoutRevision).toBe(revision)
    expect(lobby.get().routeTarget).toEqual({ x: 8, y: 1 })
    receiveLibrary({ slots: { '1': portrait }, updatedAt: 3 })
    expect(lobby.get().layoutRevision).toBe(revision + 1)
    expect(lobby.get().routeTarget).toBeNull()
    expect(lobby.world.objects.find((object) => object.id === 'seat')?.imageUrl).toBeUndefined()
    lobby.dispose()
    kernel.dispose()
  })

  test('water pushes the local player and publishes the position while remote hits do not move self', () => {
    const { lobby, kernel, publishPosition } = setup(INTERACTIVE_LAYOUT)
    lobby.hit('bob', 'water', { x: 1, y: 0 })
    lobby.update(16, null)
    expect(lobby.get().motion).toMatchObject({ px: 1, py: 1 })
    lobby.hit('alice', 'water', { x: 1, y: 0 })
    lobby.update(300, 'left')
    expect(lobby.get().motion).toMatchObject({ px: 2, py: 1 })
    expect(publishPosition).toHaveBeenLastCalledWith(expect.objectContaining({ x: 2, y: 1 }))
    lobby.dispose()
    kernel.dispose()
  })
  test('publishes seated actions and clears them on movement; remote actions follow presence', () => {
    const { lobby, kernel, fake, position, publishPosition } = setup(INTERACTIVE_LAYOUT)
    const appearanceRef = {
      source: 'official' as const,
      packageId: 'studio-avatar-one',
      versionId: 'v1',
    }
    fake.setMembers([
      { id: 'bob', data: { ...member('Bob'), appearanceRef, appearanceHeightTiles: 0.8 } },
    ])
    fake.setRoster({
      bob: {
        uid: 'bob',
        online: true,
        sessionCount: 1,
        location: { area: 'lobby' },
        lastSeen: 1000,
      },
    })
    position('bob', { x: 2, y: 2, f: 'up', m: false, t: 1000, action: 'working' })
    lobby.click({ x: 5, y: 2 })
    lobby.update(1000, null)
    expect(publishPosition).toHaveBeenLastCalledWith(
      expect.objectContaining({ action: 'seated', m: false }),
    )
    expect(lobby.get().entities.find((entity) => entity.id === 'bob')?.action).toBe('working')
    expect(lobby.get().entities.find((entity) => entity.id === 'bob')).toMatchObject({
      appearanceRef,
      heightTiles: 0.8,
    })
    position('bob', { x: 3, y: 2, f: 'right', m: true, t: 1100 })
    lobby.update(150, 'left')
    expect(publishPosition.mock.lastCall?.[0].action).toBeUndefined()
    expect(lobby.get().entities.find((entity) => entity.id === 'bob')?.action).toBeUndefined()
    lobby.dispose()
    kernel.dispose()
  })
  test('starts in movement mode and never throws until shooting is selected', () => {
    const { lobby, kernel, throwProjectile } = setup()
    expect(lobby.get().projectile).toBeNull()
    lobby.throwProjectile({ x: 20, y: 10 })
    expect(throwProjectile).not.toHaveBeenCalled()
    lobby.dispose()
    kernel.dispose()
  })

  test('opening a panel blocks movement and shots', () => {
    const { lobby, kernel, throwProjectile } = setup()
    lobby.update(16, null)
    const before = lobby.get().motion!
    kernel.host.toggleSidebar('people')
    lobby.selectProjectile('fire')
    lobby.update(150, 'right')
    lobby.throwProjectile()
    expect(lobby.get().motion!.px).toBe(before.px)
    expect(throwProjectile).not.toHaveBeenCalled()
    lobby.dispose()
    kernel.dispose()
  })

  test('floor clicks move by default, keyboard cancels the route, and shooting is opt-in', () => {
    const { lobby, kernel, throwProjectile } = setup(INTERACTIVE_LAYOUT)
    lobby.click({ x: 8, y: 1 })
    expect(lobby.get().routeTarget).toEqual({ x: 8, y: 1 })
    lobby.update(150, 'down')
    lobby.update(300, null)
    expect(lobby.get().motion).toMatchObject({ px: 1, py: 2 })
    expect(lobby.get().routeTarget).toBeNull()
    expect(throwProjectile).not.toHaveBeenCalled()
    lobby.selectProjectile('fire')
    lobby.click({ x: 8, y: 2 })
    expect(throwProjectile).toHaveBeenCalledWith(expect.objectContaining({ k: 'fire' }))
    expect(lobby.get().routeTarget).toBeNull()
    lobby.selectProjectile(null)
    lobby.click({ x: 4, y: 2 })
    lobby.update(450, null)
    expect(lobby.get().motion).toMatchObject({ px: 4, py: 2 })
    expect(throwProjectile).toHaveBeenCalledTimes(1)
    lobby.dispose()
    kernel.dispose()
  })

  test('declared objects approach an edge before seat, cafe, and game interactions', () => {
    const { lobby, kernel, renderer, throwProjectile } = setup(INTERACTIVE_LAYOUT)
    lobby.click({ x: 5, y: 2 })
    expect(lobby.get().interaction).toBeNull()
    lobby.update(1000, null)
    expect(lobby.get().interaction).toBe('Shared table')
    const seated = lobby.get().motion!
    expect(seated).toMatchObject({ px: 4, py: 2 })
    expect(lobby.world.isWalkable(seated.px, seated.py)).toBe(true)
    expect(lobby.get().entities[0].bubble).toBe('Seated · Shared table')
    expect(lobby.get().entities[0].action).toBe('seated')
    lobby.click({ x: 2, y: 4 })
    lobby.update(1500, null)
    expect(lobby.get().entities[0].action).toBeUndefined()
    expect(lobby.get().interaction).toBe('Cafe')
    expect(renderer.reaction).toHaveBeenCalledWith('alice', 'water')
    expect(lobby.get().entities[0].bubble).toBe('Coffee break')
    lobby.click({ x: 7, y: 3 })
    lobby.update(1500, null)
    expect(kernel.host.getState().activeGame?.gameId).toBe('qq-farm')
    expect(throwProjectile).not.toHaveBeenCalled()
    lobby.dispose()
    kernel.dispose()
  })

  test('panels cancel a click route and layout changes preserve a valid current tile', () => {
    const alternate = {
      ...INTERACTIVE_LAYOUT,
      rows: [
        '############',
        '#..........#',
        '#..........#',
        '#..........#',
        '#.......S..#',
        '############',
      ],
    }
    const { lobby, kernel } = setup(INTERACTIVE_LAYOUT, alternate)
    lobby.click({ x: 4, y: 1 })
    lobby.update(450, null)
    lobby.click({ x: 8, y: 1 })
    kernel.host.toggleSidebar('chat')
    lobby.update(600, 'right')
    expect(lobby.get().motion).toMatchObject({ px: 4, py: 1 })
    expect(lobby.get().routeTarget).toBeNull()
    kernel.host.toggleSidebar('chat')
    kernel.host.setSkin('alternate')
    expect(lobby.world.width).toBe(12)
    expect(lobby.get().motion).toMatchObject({ px: 4, py: 1 })
    expect(lobby.get().layoutRevision).toBe(1)
    expect(lobby.get().routeTarget).toBeNull()
    lobby.dispose()
    kernel.dispose()
  })

  test('publishes local movement and interpolates only online teammates in the lobby', () => {
    const { fake, kernel, lobby, publishPosition, position } = setup()
    fake.setMembers([
      { id: 'alice', data: member('Alice') },
      { id: 'bob', data: member('Bob') },
    ])
    fake.setRoster({
      bob: {
        uid: 'bob',
        online: true,
        sessionCount: 1,
        location: { area: 'lobby' },
        lastSeen: null,
      },
    })
    position('bob', { x: 23, y: 17, f: 'left', m: false, t: 1000 })
    lobby.update(150, 'right')
    expect(publishPosition).toHaveBeenCalledWith(expect.objectContaining({ f: 'right', t: 1000 }))
    expect(lobby.get().entities.map((entity) => entity.id)).toEqual(['alice', 'bob'])
    fake.setRoster({
      bob: {
        uid: 'bob',
        online: true,
        sessionCount: 1,
        location: { area: 'game', gameId: 'qq-farm', roomId: 'team-farm' },
        lastSeen: null,
      },
    })
    lobby.update(16, null)
    expect(lobby.get().entities.map((entity) => entity.id)).toEqual(['alice', 'bob'])
    expect(lobby.get().entities.find((entity) => entity.id === 'bob')?.action).toBe('farm')
    lobby.dispose()
    kernel.dispose()
  })

  test('respects transport cooldown and does not replay own or stale projectiles', () => {
    const { lobby, kernel, renderer, throwProjectile, shot } = setup()
    lobby.selectProjectile('water')
    lobby.update(16, null)
    lobby.throwProjectile({ x: 100, y: lobby.get().motion!.py })
    expect(throwProjectile).toHaveBeenCalledWith(expect.objectContaining({ k: 'water', a: 0 }))
    expect(renderer.projectile).toHaveBeenCalledTimes(1)
    throwProjectile.mockReturnValue(false)
    lobby.throwProjectile()
    shot('alice', { k: 'fire', x: 23, y: 17, a: 0, t: 1000, n: 1 })
    shot('bob', { k: 'fire', x: 23, y: 17, a: 0, t: 1, n: 1 })
    expect(renderer.projectile).toHaveBeenCalledTimes(1)
    shot('bob', { k: 'snow', x: 23, y: 17, a: 90, t: 1000, n: 2 })
    expect(renderer.projectile).toHaveBeenLastCalledWith({
      ownerId: 'bob',
      kind: 'snow',
      x: 23,
      y: 17,
      angleDeg: 90,
    })
    lobby.dispose()
    kernel.dispose()
  })

  test('snow freezes only the victim client for one second and bubbles expire', () => {
    const { lobby, kernel, setNow } = setup()
    lobby.update(16, null)
    const start = lobby.get().motion!
    lobby.hit('bob', 'snow')
    expect(lobby.get().frozen).toBe(false)
    lobby.update(150, 'right')
    expect(lobby.get().motion!.px).toBe(start.px + 1)
    lobby.hit('alice', 'snow')
    expect(lobby.get()).toMatchObject({ frozen: true, lastHit: 'snow' })
    const frozen = lobby.get().motion!
    kernel.events.emit('chat:said', { uid: 'alice', text: 'Hello!', at: 1000 })
    lobby.update(150, 'right')
    expect(lobby.get().frozen).toBe(true)
    expect(lobby.get().motion!.px).toBe(frozen.px)
    expect(lobby.get().entities[0].bubble).toBe('Hello!')
    setNow(1999)
    lobby.update(150, 'right')
    expect(lobby.get().frozen).toBe(true)
    expect(lobby.get().motion!.px).toBe(frozen.px)
    setNow(2000)
    lobby.update(150, 'right')
    expect(lobby.get().frozen).toBe(false)
    expect(lobby.get().motion!.px).toBe(frozen.px + 1)
    setNow(6000)
    lobby.update(16, null)
    expect(lobby.get().entities[0].bubble).toBeUndefined()
    lobby.dispose()
    kernel.dispose()
  })

  test('sign-out and disposal release presence listeners', () => {
    const { lobby, kernel, fake, stopPosition, stopProjectile, publishPosition } = setup()
    fake.signOut()
    expect(stopPosition).toHaveBeenCalledTimes(1)
    expect(stopProjectile).toHaveBeenCalledTimes(1)
    lobby.update(100, 'down')
    expect(publishPosition).not.toHaveBeenCalled()
    expect(lobby.get().motion).toBeNull()
    lobby.dispose()
    kernel.dispose()
  })
})
