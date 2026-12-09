import { deleteField, serverTimestamp, Timestamp, type DocumentData } from 'firebase/firestore'
import type * as z from 'zod/mini'
import { DELETE_FIELD, SERVER_TIME } from '@/kernel/ports/data.port.ts'

const mapLeaves = (value: unknown, mapLeaf: (leaf: unknown) => unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map((item) => mapLeaves(item, mapLeaf))
  }
  if (
    typeof value === 'object' &&
    value !== null &&
    Object.getPrototypeOf(value) === Object.prototype
  ) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, mapLeaves(item, mapLeaf)]),
    )
  }
  return mapLeaf(value)
}

const encodeDoc = (data: object): DocumentData =>
  mapLeaves(data, (leaf) =>
    leaf === SERVER_TIME ? serverTimestamp() : leaf === DELETE_FIELD ? deleteField() : leaf,
  ) as DocumentData

const decodeDoc = <TValue>(
  schema: z.ZodMiniType<TValue>,
  data: DocumentData | undefined,
  path: string,
): TValue | null => {
  if (data === undefined) {
    return null
  }
  const parsed = schema.safeParse(
    mapLeaves(data, (leaf) => (leaf instanceof Timestamp ? leaf.toMillis() : leaf)),
  )
  if (!parsed.success) {
    console.warn(`Ignoring invalid document ${path}`, parsed.error.issues)
    return null
  }
  return parsed.data
}

export { decodeDoc, encodeDoc }
