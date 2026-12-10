import type { FirestoreUsage } from '#e2e/budget/budget.types.ts'

type Field = keyof FirestoreUsage
type Snapshot = {
  metadata: { fromCache: boolean; hasPendingWrites: boolean }
  docChanges?: () => readonly unknown[]
}
type Observer = { next?: (snapshot: Snapshot) => void }

const OPERATION_FIELDS = new Map<PropertyKey, Field>([
  ['get', 'reads'],
  ['set', 'writes'],
  ['update', 'writes'],
  ['delete', 'deletes'],
])

const createTally = () => {
  const usage: FirestoreUsage = { reads: 0, writes: 0, deletes: 0, listeners: 0 }
  const add = (field: Field, amount = 1): void => {
    usage[field] += amount
  }

  const counted = <TRun extends (...args: never[]) => unknown>(field: Field, run: TRun): TRun =>
    ((...args: unknown[]) => {
      add(field)
      return Reflect.apply(run, undefined, args)
    }) as unknown as TRun

  const sized = <TRun extends (...args: never[]) => Promise<unknown>>(run: TRun): TRun =>
    (async (...args: unknown[]) => {
      const snapshot: { size: number } = await Reflect.apply(run, undefined, args)
      add('reads', Math.max(1, snapshot.size))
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
      const changes = snapshot.docChanges ? snapshot.docChanges().length : 1
      add('reads', Math.max(changes, served ? 0 : 1))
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

  return { usage, counted, sized, tracked, listening }
}

export { createTally }
