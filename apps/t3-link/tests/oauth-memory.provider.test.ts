import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createMemoryAuth } from '#oauth'
import { LINK_TIMING } from '#constants'

test('activity-link registration requests read-only orchestration access', () => {
  const auth = createMemoryAuth(new URL('http://127.0.0.1:17879/oauth/callback'))
  assert.equal(auth.provider.clientMetadata.scope, 'orchestration:read')
  auth.provider.redirectToAuthorization(
    new URL(
      'http://127.0.0.1:3773/connect-agent?scope=orchestration%3Aread+orchestration%3Aoperate&state=retained',
    ),
  )
  assert.ok(auth.authorizationUrl)
  const consent = new URL(auth.authorizationUrl)
  assert.equal(consent.searchParams.get('scope'), 'orchestration:read')
  assert.equal(consent.searchParams.get('state'), 'retained')
})

test('OAuth state must match, expires, and can be consumed only once', () => {
  let now = 1000
  const auth = createMemoryAuth(new URL('http://127.0.0.1:17879/oauth/callback'), () => now)
  const state = auth.provider.state()
  assert.equal(auth.consumeState('wrong'), false)
  assert.equal(auth.consumeState('漢'.repeat(36)), false)
  assert.equal(auth.consumeState(state), true)
  assert.equal(auth.consumeState(state), false)
  const expired = auth.provider.state()
  now += LINK_TIMING.approvalMs + 1
  assert.equal(auth.consumeState(expired), false)
})

test('revocation clears in-memory credentials and PKCE state', async () => {
  const auth = createMemoryAuth(new URL('http://127.0.0.1:17879/oauth/callback'))
  auth.provider.saveClientInformation?.({ client_id: 'client' })
  auth.provider.saveTokens({ access_token: 'private-token', token_type: 'bearer' })
  auth.provider.saveCodeVerifier('private-verifier')
  auth.provider.state()
  auth.provider.invalidateCredentials?.('tokens')
  assert.equal(auth.provider.tokens(), undefined)
  const info = await auth.provider.clientInformation()
  assert.equal(info?.client_id, 'client')
  auth.provider.invalidateCredentials?.('all')
  assert.equal(await auth.provider.clientInformation(), undefined)
  assert.throws(() => auth.provider.codeVerifier())
})
