import {
  AGENT_ALLOWED_PAIRING_KEYS,
  AGENT_CAPABILITIES,
  AGENT_DIRECTORY_CONFIG,
  AGENT_DIRECTORY_PATTERNS,
} from './constants.ts'
import type { AgentCapability, ParsedHostPairingCode } from './types.ts'

const hasControlChar = (value: string): boolean => {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index)
    if (code < 32 || code === 127) return true
  }
  return false
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isCapability = (value: unknown): value is AgentCapability =>
  typeof value === 'string' && (AGENT_CAPABILITIES as readonly string[]).includes(value)

const decodeBase64UrlBytes = (raw: string): Uint8Array | null => {
  if (!AGENT_DIRECTORY_PATTERNS.b64Url.test(raw)) return null
  const padded = raw
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(raw.length / 4) * 4, '=')
  try {
    const binary = atob(padded)
    const bytes = new Uint8Array(binary.length)
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index)
    }
    return bytes
  } catch {
    return null
  }
}

const isExactRawKey = (value: unknown): value is string => {
  if (typeof value !== 'string') return false
  const decoded = decodeBase64UrlBytes(value)
  return decoded !== null && decoded.length === AGENT_DIRECTORY_CONFIG.rawKeyBytes
}

const parseOptionalUrl = (raw: unknown, label: string): string | undefined => {
  if (raw === undefined) return undefined
  if (
    typeof raw !== 'string' ||
    raw.length > AGENT_DIRECTORY_CONFIG.maxUrlLength ||
    AGENT_DIRECTORY_PATTERNS.forbiddenSecret.test(raw)
  ) {
    throw new Error(`Invalid ${label} in pairing code.`)
  }
  let parsed: URL
  try {
    parsed = new URL(raw)
  } catch {
    throw new Error(`Invalid ${label} URL in pairing code.`)
  }
  const loopbackHttp =
    parsed.protocol === 'http:' &&
    (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')
  if (parsed.protocol !== 'https:' && !loopbackHttp) {
    throw new Error(`Pairing code ${label} must use HTTPS or loopback HTTP.`)
  }
  if (parsed.search || parsed.hash || parsed.username || parsed.password) {
    throw new Error(`Pairing code ${label} cannot include query parameters or credentials.`)
  }
  return parsed.toString().replace(/\/+$/, '')
}

const parseCapabilities = (raw: unknown): AgentCapability[] => {
  if (raw === undefined) return ['ask-readonly']
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new Error('Pairing code capabilities must be a non-empty list.')
  }
  const result: AgentCapability[] = []
  for (const item of raw) {
    if (!isCapability(item)) {
      throw new Error('Pairing code contains an unsupported capability profile.')
    }
    if (!result.includes(item)) result.push(item)
  }
  return result
}

const decodeRawPayload = (trimmed: string): Record<string, unknown> => {
  if (AGENT_DIRECTORY_PATTERNS.forbiddenSecret.test(trimmed)) {
    throw new Error(
      'Legacy invite links and secrets are blocked. Paste only a public t3p1: host code.',
    )
  }
  if (!trimmed.startsWith(AGENT_DIRECTORY_CONFIG.pairingPrefix)) {
    throw new Error('Pairing code must start with t3p1:.')
  }
  const encoded = trimmed.slice(AGENT_DIRECTORY_CONFIG.pairingPrefix.length)
  if (
    encoded.length < AGENT_DIRECTORY_CONFIG.minPayloadLength ||
    encoded.length > AGENT_DIRECTORY_CONFIG.maxPayloadLength
  ) {
    throw new Error('Pairing code length is out of bounds.')
  }
  const bytes = decodeBase64UrlBytes(encoded)
  if (!bytes) throw new Error('Pairing code is not valid base64url.')
  let parsed: unknown
  try {
    parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    throw new Error('Pairing code payload is not valid UTF-8 JSON.')
  }
  if (!isRecord(parsed)) throw new Error('Pairing code payload must be an object.')
  for (const key of Object.keys(parsed)) {
    if (!AGENT_ALLOWED_PAIRING_KEYS.has(key)) {
      throw new Error(`Pairing code contains a disallowed field: ${key}.`)
    }
  }
  return parsed
}

const computeDeviceFingerprint = async (identity: {
  readonly uid: string
  readonly deviceId: string
  readonly signPub: string
  readonly kxPub: string
}): Promise<string> => {
  const preimage = `${AGENT_DIRECTORY_CONFIG.fingerprintDomain}:${identity.uid}:${identity.deviceId}:${identity.signPub}:${identity.kxPub}`
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(preimage))
  const hex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, AGENT_DIRECTORY_CONFIG.fingerprintHexChars)
    .toUpperCase()
  const groups: string[] = []
  for (let index = 0; index < hex.length; index += 4) {
    groups.push(hex.slice(index, index + 4))
  }
  return groups.join('-')
}

const validateHostFields = (payload: Record<string, unknown>) => {
  if (payload.v !== 1) throw new Error('Unsupported pairing code version.')
  if (payload.role !== 'host') {
    throw new Error('Only host t3p1: pairing codes can be published in the directory.')
  }
  if (typeof payload.uid !== 'string' || !AGENT_DIRECTORY_PATTERNS.uid.test(payload.uid)) {
    throw new Error('Pairing code has an invalid host UID.')
  }
  if (
    typeof payload.deviceId !== 'string' ||
    !AGENT_DIRECTORY_PATTERNS.deviceId.test(payload.deviceId)
  ) {
    throw new Error('Pairing code has an invalid device ID.')
  }
  if (
    typeof payload.name !== 'string' ||
    payload.name.trim().length === 0 ||
    payload.name.length > AGENT_DIRECTORY_CONFIG.maxNameLength ||
    hasControlChar(payload.name) ||
    AGENT_DIRECTORY_PATTERNS.forbiddenSecret.test(payload.name)
  ) {
    throw new Error('Pairing code has an invalid display name.')
  }
  if (!isExactRawKey(payload.signPub) || !isExactRawKey(payload.kxPub)) {
    throw new Error('Pairing code public keys must be 32-byte base64url values.')
  }
  return {
    hostUid: payload.uid,
    deviceId: payload.deviceId,
    displayName: payload.name.trim(),
    signPub: payload.signPub,
    kxPub: payload.kxPub,
    capabilities: parseCapabilities(payload.capabilities),
    relayUrl: parseOptionalUrl(payload.relayUrl, 'relayUrl'),
    rtdbUrl: parseOptionalUrl(payload.rtdbUrl, 'rtdbUrl'),
  }
}

const parseHostPairingCode = async (rawCode: string): Promise<ParsedHostPairingCode> => {
  const trimmed = rawCode.trim()
  const payload = decodeRawPayload(trimmed)
  const fields = validateHostFields(payload)
  const fingerprint = await computeDeviceFingerprint({
    uid: fields.hostUid,
    deviceId: fields.deviceId,
    signPub: fields.signPub,
    kxPub: fields.kxPub,
  })
  return {
    code: trimmed,
    ...fields,
    fingerprint,
    shortFingerprint: fingerprint.slice(0, AGENT_DIRECTORY_CONFIG.shortFingerprintChars),
  }
}

const toPeerAlias = (displayName: string, fallback: string): string => {
  const cleaned = displayName
    .toLowerCase()
    .replace(AGENT_DIRECTORY_PATTERNS.aliasStrip, '-')
    .replace(AGENT_DIRECTORY_PATTERNS.edgeDash, '')
    .slice(0, 32)
  return cleaned.length > 0 ? cleaned : fallback
}

const formatT3CodeConnectPrompt = (card: ParsedHostPairingCode): string =>
  `Connect me to ${card.displayName}'s agent: ${card.code}`

const formatCliConnectCommand = (card: ParsedHostPairingCode): string =>
  `t3-agent connect ${card.code} --name ${toPeerAlias(card.displayName, card.deviceId)}`

export {
  computeDeviceFingerprint,
  formatCliConnectCommand,
  formatT3CodeConnectPrompt,
  parseHostPairingCode,
  toPeerAlias,
}
