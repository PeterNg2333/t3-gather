import { randomUUID, timingSafeEqual } from 'node:crypto'
import type { OAuthClientProvider } from '@modelcontextprotocol/sdk/client/auth.js'
import type {
  OAuthClientInformationMixed,
  OAuthTokens,
} from '@modelcontextprotocol/sdk/shared/auth.js'
import { LINK_TIMING } from './constants.ts'

const READ_SCOPE = 'orchestration:read'

type CredentialScope = 'all' | 'client' | 'tokens' | 'verifier' | 'discovery'

interface MemoryAuth {
  provider: OAuthClientProvider & Required<Pick<OAuthClientProvider, 'state'>>
  clear(): void
  readonly authorizationUrl: string | undefined
  consumeState(state: unknown): boolean
}

const createMemoryAuth = (redirectUrl: URL, now: () => number = Date.now): MemoryAuth => {
  let clientInfo: OAuthClientInformationMixed | undefined
  let tokens: OAuthTokens | undefined
  let verifier: string | undefined
  let pendingState: string | undefined
  let authorizationUrl: string | undefined
  let startedAt = 0
  const clear = () => {
    clientInfo = undefined
    tokens = undefined
    verifier = undefined
    pendingState = undefined
    authorizationUrl = undefined
  }
  const provider: MemoryAuth['provider'] = {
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
    invalidateCredentials: (scope: CredentialScope) => {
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
export type { MemoryAuth }
