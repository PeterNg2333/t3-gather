import { onValue, ref, runTransaction } from 'firebase/database'
import type { Database } from 'firebase/database'
import type { GameRoom, GameServices, Player } from '../core/games'

type RoomRecord<State> = {
  version: number
  revision: number
  state: State
  updatedBy: string
  updatedAt: number
  receipts: Record<string, number>
}

function pathKey(value: string) {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(value)) throw new Error('Invalid game or room ID.')
  return value
}

export function createGameServices(db: Database, player: Player, gameId: string,
  now: () => number = Date.now): GameServices {
  const root = 'gatherGames/' + pathKey(gameId) + '/'
  return {
    player, now,
    openRoom<State>(roomId: string): GameRoom<State> {
      const room = ref(db, root + pathKey(roomId))
      return {
        subscribe(receive, fail) {
          return onValue(room, snapshot => receive(snapshot.val()?.state ?? null), fail)
        },
        async transact(change) {
          // Pin a complete snapshot while the reducer runs, including calls outside a mounted view.
          let unsubscribe = () => {}
          const ready = new Promise<void>((resolve, reject) => {
            unsubscribe = onValue(room, () => resolve(), reject)
          })
          const actionId = crypto.randomUUID()
          const timestamp = now()
          try {
            await ready
            let rejection: Error | undefined
            await runTransaction(room, (current: RoomRecord<State> | null) => {
              rejection = undefined
              try {
                if (current && current.version !== 1) throw new Error('This room needs a newer version of Gather.')
                if (current?.receipts?.[actionId]) return undefined
                const state = change(current?.state ?? null, { player, now: timestamp })
                // Reject invalid JSON inside our callback so SDK retries can abort cleanly.
                JSON.stringify(state, (key, value) => {
                  if (/[.#$\[\]/\u0000-\u001f\u007f]/.test(key) || value === undefined || typeof value === 'function' ||
                      typeof value === 'symbol' || typeof value === 'bigint' || (typeof value === 'number' && !Number.isFinite(value))) {
                    throw new Error('Game saves must use JSON values and valid database keys.')
                  }
                  return value
                })
                const receipts = Object.fromEntries(Object.entries(current?.receipts ?? {})
                  .sort((a, b) => b[1] - a[1]).slice(0, 63))
                receipts[actionId] = timestamp
                return {
                  version: 1, revision: (current?.revision ?? 0) + 1, state,
                  updatedBy: player.uid, updatedAt: timestamp, receipts,
                }
              } catch (failure) {
                // Throwing from an SDK retry callback can leave its transaction pending.
                rejection = failure instanceof Error ? failure : new Error(String(failure))
                return undefined
              }
            }, { applyLocally: false })
            if (rejection) throw rejection
          } finally { unsubscribe() }
        },
      }
    },
  }
}
