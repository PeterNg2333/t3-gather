import assert from 'node:assert/strict'
import test from 'node:test'
import { createAppServer } from '../packages/server/index.mjs'
import { lobbySnapshotSchema, worldManifestSchema } from '../packages/shared/index.ts'
import { createGatherEngine } from '../packages/web/src/core/engine.ts'
import { createMemoryLobbyStore } from '../packages/web/src/core/lobby.ts'
import { hdTownManifest } from '../packages/web/src/worlds/hd-town/manifest.ts'
import { seerStarshipManifest } from '../packages/web/src/worlds/seer-starship/manifest.ts'

const noopRenderer = {
  drawBackdrop: () => {},
  drawFacility: () => {},
  drawActor: () => {},
}

const dummyRoomStore = {
  read: async () => null,
  send: async (_key, revision, _player, action) => ({ revision: revision + 1, state: action }),
}

test('built-in world manifests validate cleanly and define distinct layouts & HD assets', () => {
  const seer = worldManifestSchema.parse(seerStarshipManifest)
  const hd = worldManifestSchema.parse(hdTownManifest)

  assert.equal(seer.renderMode, 'cel')
  assert.equal(hd.renderMode, 'hd2d')
  assert.notEqual(seer.hud.dockStyle, hd.hud.dockStyle)
  assert.equal(hd.hud.dockStyle, 'rpg-hd')

  assert.ok(hd.rooms[0].backgroundImage?.endsWith('.webp'))
  assert.ok(seer.rooms[0].backgroundImage?.endsWith('.webp'))
  assert.ok(seer.rooms[1].backgroundImage?.endsWith('.webp'))
  const seerComms = seer.rooms[0].facilities.find((f) => f.kind === 'comms')
  const hdComms = hd.rooms[0].facilities.find((f) => f.kind === 'comms')
  assert.ok(seerComms && hdComms)
  assert.ok(seerComms.spriteUrl?.endsWith('.webp'))
  assert.ok(hdComms.spriteUrl?.endsWith('.webp'))
  assert.notDeepEqual(
    { x: seerComms.x, y: seerComms.y },
    { x: hdComms.x, y: hdComms.y },
  )
  assert.ok(hd.rooms[0].obstacles.length > 0)
  assert.ok(seer.rooms[0].obstacles.length > 0)
  for (const av of hd.avatars) {
    assert.ok(av.spriteUrl?.endsWith('.webp'))
    assert.ok(av.charredSpriteUrl?.endsWith('.webp'))
  }
  for (const av of seer.avatars) {
    assert.ok(av.spriteUrl?.endsWith('.webp'))
    assert.ok(av.charredSpriteUrl?.endsWith('.webp'))
  }
})

test('worldManifestSchema rejects unsafe CSS directives', () => {
  const withImport = worldManifestSchema.safeParse({
    ...hdTownManifest,
    css: '@import url("https://evil.example/a.css");',
  })
  assert.equal(withImport.success, false)

  const withUrl = worldManifestSchema.safeParse({
    ...seerStarshipManifest,
    css: '.gather-shell { background: url(https://evil.example/leak.png); }',
  })
  assert.equal(withUrl.success, false)
})

test('createGatherEngine rejects duplicate world IDs', () => {
  const player = 'a'.repeat(32)
  assert.throws(
    () =>
      createGatherEngine({
        cabins: [],
        games: [],
        worlds: [
          { id: hdTownManifest.id, manifest: hdTownManifest, renderer: noopRenderer },
          { id: hdTownManifest.id, manifest: hdTownManifest, renderer: noopRenderer },
        ],
        roomStore: dummyRoomStore,
        lobbyStore: createMemoryLobbyStore(),
        player,
      }),
    /Duplicate plugin ID: hd-town/,
  )
})

test('HTTP server serves HD WebP assets, gomoku, lunch-spinner, and lobby round-trips', async (t) => {
  const server = createAppServer()
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))

  const addr = server.address()
  const baseUrl = `http://127.0.0.1:${addr.port}`
  const player = '0123456789abcdef0123456789abcdef'

  // HD Town & Seer Starship HD WebP asset routes
  for (const assetPath of [
    '/assets/hd-town/town-bg.webp',
    '/assets/seer-hd/lab-bg.webp',
    '/assets/seer-hd/bot-cyan.webp',
  ]) {
    const assetRes = await fetch(`${baseUrl}${assetPath}`)
    assert.equal(assetRes.status, 200)
    assert.equal(assetRes.headers.get('content-type'), 'image/webp')
    const assetBuf = await assetRes.arrayBuffer()
    assert.ok(assetBuf.byteLength > 10_000)
  }

  // Gomoku room round-trip
  const g0 = await fetch(`${baseUrl}/api/games/gomoku/rooms/test-room`)
  assert.equal(g0.status, 200)
  assert.equal(await g0.json(), null)

  const g1 = await fetch(`${baseUrl}/api/games/gomoku/rooms/test-room`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ revision: 0, player, action: { row: 7, column: 7 } }),
  })
  assert.equal(g1.status, 200)
  const gSnap = await g1.json()
  assert.equal(gSnap.revision, 1)
  assert.equal(gSnap.state.board[7 * 15 + 7], 'black')

  // Lunch Spinner round-trip
  const l1 = await fetch(`${baseUrl}/api/games/lunch-spinner/rooms/test-room`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ revision: 0, player, action: { choices: ['Ramen', 'Sushi'] } }),
  })
  assert.equal(l1.status, 200)
  const lSnap = await l1.json()
  assert.equal(lSnap.revision, 1)
  assert.ok(['Ramen', 'Sushi'].includes(lSnap.state.choice))

  // Lobby presence + To All broadcast + Fire/Water shoot events
  const pRes = await fetch(`${baseUrl}/api/lobby/main`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: 'presence',
      player,
      name: 'Red',
      worldId: 'hd-town',
      roomId: 'pallet-plaza',
      avatarId: 'red',
      status: 'coding',
      note: 'Exploring Pallet Town HD',
      x: 480,
      y: 272,
      facing: 'down',
    }),
  })
  assert.equal(pRes.status, 200)

  const cRes = await fetch(`${baseUrl}/api/lobby/main`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: 'chat',
      player,
      senderName: 'Red',
      worldId: 'hd-town',
      roomId: 'pallet-plaza',
      text: 'Meet at **Lakeside Pier**!',
      broadcast: true,
    }),
  })
  assert.equal(cRes.status, 200)

  const sFire = await fetch(`${baseUrl}/api/lobby/main`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: 'shoot',
      player,
      senderName: 'Red',
      worldId: 'hd-town',
      roomId: 'pallet-plaza',
      ammoId: 'ember',
      effect: 'char',
      startX: 480,
      startY: 220,
      tx: 242,
      ty: 236,
      targetId: 'npc-may',
    }),
  })
  assert.equal(sFire.status, 200)

  const finalRes = await fetch(`${baseUrl}/api/lobby/main`)
  assert.equal(finalRes.status, 200)
  const snapshot = lobbySnapshotSchema.parse(await finalRes.json())
  assert.equal(snapshot.peers.length, 1)
  assert.equal(snapshot.peers[0].worldId, 'hd-town')
  assert.equal(snapshot.events.length, 2)
  assert.equal(snapshot.events[0].broadcast, true)
  assert.equal(snapshot.events[1].effect, 'char')
})
