import assert from 'node:assert/strict'
import { test } from 'node:test'
import { UnauthorizedError } from '@modelcontextprotocol/sdk/client/auth.js'
import { createT3Connection } from '#t3'

const setup = () => {
  let provider
  let authorized = false
  let revoked = false
  const calls = []
  const connection = createT3Connection(
    new URL('http://127.0.0.1:3773/mcp'),
    new URL('http://127.0.0.1:17879/oauth/callback'),
    {
      now: () => 1234,
      makeTransport: (auth) => {
        provider = auth
        return {
          finishAuth: async (code) => {
            assert.equal(code, 'approved-code')
            authorized = true
            provider.saveTokens({ access_token: 'private-token' })
          },
        }
      },
      makeClient: () => ({
        connect: async () => {
          if (!authorized) {
            const state = provider.state()
            provider.saveCodeVerifier('private-verifier')
            provider.redirectToAuthorization(
              new URL(`http://127.0.0.1:3773/authorize?state=${state}`),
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

test('SDK connection needs explicit OAuth approval and calls only the status list', async () => {
  const { connection, calls } = setup()
  await assert.rejects(connection.sample(), (error) => error.status === 401)
  const authorizationUrl = await connection.begin()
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
  const state = new URL(await connection.begin()).searchParams.get('state')
  await connection.approve('approved-code', state)
  assert.equal(provider().tokens().access_token, 'private-token')
  revoke()
  await assert.rejects(connection.sample(), (error) => error.status === 401)
  assert.equal(provider().tokens(), undefined)
  await assert.rejects(connection.sample(), (error) => error.status === 401)
  await connection.dispose()
})
