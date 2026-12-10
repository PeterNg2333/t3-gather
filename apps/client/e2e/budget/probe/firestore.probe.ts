import * as sdk from 'firebase/firestore'
import { BUDGET_PROBE } from '#e2e/budget/budget.constants.ts'
import { createTally } from '#e2e/budget/probe/firestore-tally.ts'

const tally = createTally()
Object.defineProperty(globalThis, BUDGET_PROBE.firestoreGlobal, { value: tally.usage })

const onSnapshot = ((...args: unknown[]) => {
  const at = args.findIndex(
    (arg, index) =>
      index > 0 &&
      (typeof arg === 'function' || (typeof arg === 'object' && arg !== null && 'next' in arg)),
  )
  const wrapped = at < 0 ? args : args.with(at, tally.listening(args[at]))
  return Reflect.apply(sdk.onSnapshot, undefined, wrapped)
}) as typeof sdk.onSnapshot

const writeBatch: typeof sdk.writeBatch = (firestore) => tally.tracked(sdk.writeBatch(firestore))

const runTransaction: typeof sdk.runTransaction = (firestore, update, options) =>
  sdk.runTransaction(firestore, (transaction) => update(tally.tracked(transaction)), options)

const getDoc = tally.counted('reads', sdk.getDoc)
const getDocFromServer = tally.counted('reads', sdk.getDocFromServer)
const getCountFromServer = tally.counted('reads', sdk.getCountFromServer)
const getAggregateFromServer = tally.counted('reads', sdk.getAggregateFromServer)
const getDocs = tally.sized(sdk.getDocs)
const getDocsFromServer = tally.sized(sdk.getDocsFromServer)
const setDoc = tally.counted('writes', sdk.setDoc)
const updateDoc = tally.counted('writes', sdk.updateDoc)
const addDoc = tally.counted('writes', sdk.addDoc)
const deleteDoc = tally.counted('deletes', sdk.deleteDoc)

export {
  addDoc,
  deleteDoc,
  getAggregateFromServer,
  getCountFromServer,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  onSnapshot,
  runTransaction,
  setDoc,
  updateDoc,
  writeBatch,
}
export * from 'firebase/firestore'
