import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  DEFAULT_SNAPSHOT,
  expandFarmRoom,
  resolveSnapshotValue,
  resolveStringTokens,
  toFirestoreDocument,
} from '../scripts/seed-emulator.mjs'
import {
  decryptSnapshot,
  encryptSnapshot,
  isEncryptedEnvelope,
  sanitizeSnapshot,
  validateSnapshotStructure,
} from '../scripts/snapshot-tools.mjs'

test('prod-like snapshot has valid structure and zero real email domains', () => {
  const text = readFileSync(DEFAULT_SNAPSHOT, 'utf8')
  const parsed = JSON.parse(text)
  validateSnapshotStructure(parsed)
  assert.ok(parsed.accounts.some((account) => account.alias === 'legacy'))
  assert.ok(parsed.accounts.some((account) => account.alias === 'maxed'))
  const emails = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) ?? []
  for (const email of emails) {
    assert.ok(
      email.endsWith('@example.com') || email.endsWith('@team.example.com'),
      `Non-example email found in public snapshot: ${email}`,
    )
  }
})

test('resolveStringTokens and resolveSnapshotValue resolve UIDs, canonical DMs, and offsets', () => {
  const uidMap = new Map([
    ['alice', 'uidZ'],
    ['bob', 'uidA'],
  ])
  assert.equal(resolveStringTokens('{{dm:alice:bob}}', uidMap), 'dm_uidA_uidZ')
  const now = 1_700_000_000_000
  const resolved = resolveSnapshotValue(
    {
      owner: '{{uid:alice}}',
      updatedAt: { __timestampOffsetMs: -60_000 },
      plantedAt: { __nowOffsetMs: -30_000 },
    },
    uidMap,
    now,
  )
  assert.equal(resolved.owner, 'uidZ')
  assert.equal(resolved.plantedAt, now - 30_000)
  assert.equal(resolved.updatedAt.__firestoreTimestamp, new Date(now - 60_000).toISOString())
  const doc = toFirestoreDocument(resolved)
  assert.equal(doc.fields.owner.stringValue, 'uidZ')
  assert.equal(doc.fields.plantedAt.integerValue, String(now - 30_000))
  assert.equal(doc.fields.updatedAt.timestampValue, new Date(now - 60_000).toISOString())
})

test('expandFarmRoom creates legacy players without optional fields and maxed players with caps', () => {
  const snapshot = JSON.parse(readFileSync(DEFAULT_SNAPSHOT, 'utf8'))
  const uidMap = new Map(snapshot.accounts.map((acc, i) => [acc.alias, `uid${i}`]))
  const accountMap = new Map(snapshot.accounts.map((acc) => [acc.alias, acc]))
  const expanded = expandFarmRoom(
    snapshot.firestore.gameRooms['qq-farm__team-farm'].__seedFarmRoom,
    uidMap,
    accountMap,
    1_700_000_000_000,
  )
  const legacyPlayer = expanded.state.players[uidMap.get('legacy')]
  const maxedPlayer = expanded.state.players[uidMap.get('maxed')]
  assert.equal(legacyPlayer.production, undefined)
  assert.equal(legacyPlayer.social, undefined)
  assert.equal(legacyPlayer.plots.length, 18)
  assert.equal(maxedPlayer.seeds.radish, 999)
  assert.equal(maxedPlayer.log.length, 20)
})

test('sanitizeSnapshot strips real emails, UIDs, sub IDs, DM text, nested identities, and external URLs', () => {
  const raw = {
    accounts: [
      {
        uid: 'realUid123456',
        sub: 'googleSub987654',
        email: 'jane@company.io',
        displayName: 'Jane Real',
      },
    ],
    firestore: {
      members: {
        googleSub987654: {
          displayName: 'Jane Real',
          statusText: 'Secret internal project',
          avatar: { presetId: 'default', customImageUrl: 'https://private.example.org/pic.png' },
        },
      },
      assetLibraries: {
        realUid123456: {
          slots: {
            0: {
              id: 'a1',
              name: 'See https://cdn.private.org/inline.png note',
              kind: 'furniture',
              imageUrl: 'https://cdn.private.org/a.png',
            },
          },
        },
      },
      gameRooms: {
        'qq-farm__team-farm': {
          state: {
            players: {
              realUid123456: {
                displayName: 'Jane Real',
                log: [{ actorName: 'Jane Real', message: 'Jane harvested secret crop' }],
              },
            },
          },
        },
      },
      conversations: {
        dm_realUid123456_other: {
          lastMessageText: 'Confidential salary details for jane@company.io',
        },
      },
    },
  }
  const safe = sanitizeSnapshot(raw)
  const serialized = JSON.stringify(safe)
  assert.equal(serialized.includes('jane@company.io'), false)
  assert.equal(serialized.includes('realUid123456'), false)
  assert.equal(serialized.includes('googleSub987654'), false)
  assert.equal(serialized.includes('Jane Real'), false)
  assert.equal(serialized.includes('Confidential salary'), false)
  assert.equal(serialized.includes('https://private.example.org'), false)
  assert.equal(serialized.includes('https://cdn.private.org'), false)
  assert.equal(safe.accounts.length, 1)
  assert.equal(safe.accounts[0].email, 'player1@team.example.com')
})

test('encryptSnapshot and decryptSnapshot round-trip private snapshots with AES-256-GCM', () => {
  const plain = JSON.stringify({ accounts: [{ alias: 'a' }], firestore: {} })
  const encrypted = encryptSnapshot(plain, 'team-passphrase-123')
  assert.equal(isEncryptedEnvelope(encrypted), true)
  assert.equal(encrypted.includes('firestore'), false)
  const decrypted = decryptSnapshot(encrypted, 'team-passphrase-123')
  assert.equal(decrypted, plain)
  assert.throws(() => decryptSnapshot(encrypted, 'wrong-passphrase'))
})
