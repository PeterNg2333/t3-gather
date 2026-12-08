import type { JsonObject, JsonValue } from './types.ts'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isJsonValue = (value: unknown): value is JsonValue => {
  if (value === null || ['string', 'boolean'].includes(typeof value)) return true
  if (typeof value === 'number') return Number.isFinite(value)
  if (Array.isArray(value)) return value.every(isJsonValue)
  return isRecord(value) && Object.values(value).every(isJsonValue)
}

const isJsonObject = (value: unknown): value is JsonObject => isRecord(value) && isJsonValue(value)

const errorCode = (error: unknown): string =>
  error instanceof Error && /^[A-Z0-9_]+$/.test(error.message) ? error.message : ''

const errorStatus = (error: unknown): number | undefined =>
  isRecord(error) && typeof error.status === 'number' ? error.status : undefined

export { errorCode, errorStatus, isJsonObject, isJsonValue, isRecord }
