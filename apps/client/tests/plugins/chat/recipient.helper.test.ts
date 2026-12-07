import { expect, test } from 'vitest'
import {
  conversationFor,
  mentionQuery,
  recipientsFor,
  removeMention,
} from '@/plugins/chat/recipient.helper.ts'

test('@All keeps the shared conversation and individual targets keep private routing', () => {
  const targets = recipientsFor([
    {
      uid: 'alice',
      displayName: 'Alice',
      avatar: { presetId: 'default' },
      isSelf: true,
      online: true,
      location: null,
    },
    {
      uid: 'bob',
      displayName: 'Bob',
      avatar: { presetId: 'default' },
      isSelf: false,
      online: true,
      location: null,
    },
  ])
  expect(targets.map((target) => target.label)).toEqual(['All', 'T3', 'agent', 'Bob'])
  expect(conversationFor(targets[0], 'alice')).toBe('team-general')
  expect(conversationFor(targets[3], 'alice')).toBe('dm_alice_bob')
  expect(conversationFor(targets[1], 'alice')).toBeNull()
  expect(mentionQuery('ordinary message')).toBeNull()
  expect(mentionQuery('hello @Al')).toBe('Al')
  expect(removeMention('hello @All')).toBe('hello')
})
