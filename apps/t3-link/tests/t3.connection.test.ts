import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  UnauthorizedError,
  type OAuthClientProvider,
} from '@modelcontextprotocol/sdk/client/auth.js'
import { createT3Connection, LinkUnavailable } from '#t3'

const setup = () => {
  let provider: OAuthClientProvider | undefined
  let authorized = false
  let revoked = false
  const calls: { name: string; arguments: Record<string, unknown> }[] = []
  const connection = createT3Connection(
    new URL('http://127.0.0.1:3773/mcp'),
    new URL('http://127.0.0.1:17879/oauth/callback'),
    {
      now: () => 1234,
      makeTransport: (auth) => {
        provider = auth
        return {
          start: async () => {},
          send: async () => {},
          close: async () => {},
          finishAuth: async (code) => {
            assert.equal(code, 'approved-code')
            authorized = true
            await auth.saveTokens({ access_token: 'private-token', token_type: 'bearer' })
          },
        }
      },
      makeClient: () => ({
        connect: async () => {
          if (!authorized && provider) {
            const state = await provider.state?.()
            await provider.saveCodeVerifier('private-verifier')
            await provider.redirectToAuthorization(
              new URL(`http://127.0.0.1:3773/authorize?state=${state ?? ''}`),
            )
            throw new UnauthorizedError()
          }
        },
        callTool: async (call) => {
          if (revoked) throw new UnauthorizedError()
          calls.push(call)
          return {
            structuredContent: { threads: [{ status: 'running', title: 'Private project' }] },
          }
        },
        close: async () => {},
      }),
    },
  )
  return {
    connection,
    calls,
    provider: () => provider,
    revoke: () => {
      revoked = true
    },
  }
}

const isStatus =
  (status: number) =>
  (error: unknown): boolean =>
    error instanceof LinkUnavailable && error.status === status

test('SDK connection needs explicit OAuth approval and calls only the status list', async () => {
  const { connection, calls } = setup()
  await assert.rejects(connection.sample(), isStatus(401))
  const authorizationUrl = await connection.begin()
  assert.ok(authorizationUrl)
  const state = new URL(authorizationUrl).searchParams.get('state')
  assert.equal(await connection.approve('approved-code', 'wrong'), false)
  assert.equal(await connection.approve('approved-code', state), true)
  assert.equal(await connection.approve('approved-code', state), false)
  assert.deepEqual(await connection.sample(), { active: true, at: 1234 })
  assert.ok(calls.length > 0)
  for (const call of calls) {
    assert.equal(call.name, 't3_thread_list')
    assert.deepEqual(call.arguments, {
      allProjects: true,
      includeSubagents: true,
      statuses: ['starting', 'running'],
      limit: 100,
    })
  }
  await connection.dispose()
})

test('revoked OAuth clears credentials and never returns a cached active status', async () => {
  const { connection, provider, revoke } = setup()
  const authorizationUrl = await connection.begin()
  assert.ok(authorizationUrl)
  const state = new URL(authorizationUrl).searchParams.get('state')
  await connection.approve('approved-code', state)
  assert.equal((await provider()?.tokens())?.access_token, 'private-token')
  revoke()
  await assert.rejects(connection.sample(), isStatus(401))
  assert.equal(await provider()?.tokens(), undefined)
  await assert.rejects(connection.sample(), isStatus(401))
  await connection.dispose()
})
