import type { FirestoreUsage } from '#e2e/budget/budget.types.ts'

type Field = Exclude<keyof FirestoreUsage, 'docBytes'>
type DocLike = { data?: () => unknown }
type Snapshot = {
  metadata: { fromCache: boolean; hasPendingWrites: boolean }
  data?: () => unknown
  docChanges?: () => readonly ({ doc?: DocLike } | undefined)[]
}
type Observer = { next?: (snapshot: Snapshot) => void }

const OPERATION_FIELDS = new Map<PropertyKey, Field>([
  ['get', 'reads'],
  ['set', 'writes'],
  ['update', 'writes'],
  ['delete', 'deletes'],
])

const encoder = new TextEncoder()

const binaryAsText = (_key: string, value: unknown): unknown =>
  typeof value === 'object' &&
  value !== null &&
  'toBase64' in value &&
  typeof value.toBase64 === 'function'
    ? String(value.toBase64())
    : value

const bytesOf = (value: unknown): number =>
  value === undefined ? 0 : encoder.encode(JSON.stringify(value, binaryAsText)).byteLength

const docBytes = (doc: DocLike | undefined): number =>
  typeof doc?.data === 'function' ? bytesOf(doc.data()) : 0

const createTally = () => {
  const usage: FirestoreUsage = { reads: 0, writes: 0, deletes: 0, listeners: 0, docBytes: 0 }
  const add = (field: Field, amount = 1): void => {
    usage[field] += amount
  }

  const recordDocument = (snapshot: unknown): unknown => {
    usage.docBytes += docBytes(snapshot as DocLike)
    return snapshot
  }

  const counted = <TRun extends (...args: never[]) => unknown>(field: Field, run: TRun): TRun =>
    ((...args: unknown[]) => {
      add(field)
      return Reflect.apply(run, undefined, args)
    }) as unknown as TRun

  const read = <TRun extends (...args: never[]) => Promise<unknown>>(run: TRun): TRun =>
    (async (...args: unknown[]) => {
      add('reads')
      return recordDocument(await Reflect.apply(run, undefined, args))
    }) as unknown as TRun

  const sized = <TRun extends (...args: never[]) => Promise<unknown>>(run: TRun): TRun =>
    (async (...args: unknown[]) => {
      const snapshot: { size: number; docs?: readonly DocLike[] } = await Reflect.apply(
        run,
        undefined,
        args,
      )
      add('reads', Math.max(1, snapshot.size))
      for (const doc of snapshot.docs ?? []) usage.docBytes += docBytes(doc)
      return snapshot
    }) as unknown as TRun

  const tracked = <TTarget extends object>(target: TTarget): TTarget => {
    const proxy: TTarget = new Proxy(target, {
      get: (object, key) => {
        const value: unknown = Reflect.get(object, key)
        if (typeof value !== 'function') return value
        return (...args: unknown[]) => {
          const field = OPERATION_FIELDS.get(key)
          if (field) add(field)
          const result: unknown = Reflect.apply(value, object, args)
          if (key === 'get') return Promise.resolve(result).then(recordDocument)
          return result === object ? proxy : result
        }
      },
    })
    return proxy
  }

  const listening = (receiver: unknown): unknown => {
    add('listeners')
    let served = false
    const count = (snapshot: Snapshot): void => {
      if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return
      const changes = snapshot.docChanges ? snapshot.docChanges() : null
      add('reads', Math.max(changes ? changes.length : 1, served ? 0 : 1))
      usage.docBytes += changes
        ? changes.reduce((sum, change) => sum + docBytes(change?.doc), 0)
        : docBytes(snapshot)
      served = true
    }
    if (typeof receiver === 'function')
      return (snapshot: Snapshot) => {
        count(snapshot)
        return Reflect.apply(receiver, undefined, [snapshot])
      }
    if (typeof receiver !== 'object' || receiver === null || !('next' in receiver)) return receiver
    const observer = receiver as Observer
    return {
      ...observer,
      next: (snapshot: Snapshot) => {
        count(snapshot)
        observer.next?.(snapshot)
      },
    }
  }

  return { usage, counted, read, sized, tracked, listening }
}

export { createTally }
