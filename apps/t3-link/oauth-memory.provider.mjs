import { randomUUID, timingSafeEqual } from 'node:crypto'
import { LINK_TIMING } from './constants.mjs'

const READ_SCOPE = 'orchestration:read'

const createMemoryAuth = (redirectUrl, now = Date.now) => {
  let clientInfo
  let tokens
  let verifier
  let pendingState
  let authorizationUrl
  let startedAt = 0
  const clear = () => {
    clientInfo = undefined
    tokens = undefined
    verifier = undefined
    pendingState = undefined
    authorizationUrl = undefined
  }
  const provider = {
    redirectUrl,
    clientMetadata: {
      client_name: 'T3 Gather Activity Link',
      redirect_uris: [redirectUrl.href],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
      scope: READ_SCOPE,
    },
    state: () => {
      pendingState = randomUUID()
      startedAt = now()
      return pendingState
    },
    clientInformation: () => clientInfo,
    saveClientInformation: (value) => {
      clientInfo = value
    },
    tokens: () => tokens,
    saveTokens: (value) => {
      tokens = value
    },
    saveCodeVerifier: (value) => {
      verifier = value
    },
    codeVerifier: () => {
      if (!verifier) throw new Error('Start the T3 approval again.')
      return verifier
    },
    redirectToAuthorization: (url) => {
      const readOnlyUrl = new URL(url)
      readOnlyUrl.searchParams.set('scope', READ_SCOPE)
      authorizationUrl = readOnlyUrl.href
    },
    invalidateCredentials: (scope) => {
      if (scope === 'all') clear()
      if (scope === 'client') clientInfo = undefined
      if (scope === 'tokens') tokens = undefined
      if (scope === 'verifier') verifier = undefined
    },
  }
  return {
    provider,
    clear,
    get authorizationUrl() {
      return authorizationUrl
    },
    consumeState: (state) => {
      const expected = pendingState
      if (
        !expected ||
        typeof state !== 'string' ||
        !/^[0-9a-f-]{36}$/.test(state) ||
        now() - startedAt > LINK_TIMING.approvalMs
      )
        return false
      if (!timingSafeEqual(Buffer.from(expected), Buffer.from(state))) return false
      pendingState = undefined
      authorizationUrl = undefined
      return true
    },
  }
}

export { createMemoryAuth }
