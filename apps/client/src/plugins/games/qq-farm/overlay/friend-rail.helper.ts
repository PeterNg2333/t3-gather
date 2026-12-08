import type { Uid, User } from '@/kernel/sdk.ts'
import type { FarmRoomState } from '../model/types.ts'
import { friendActionCounts } from '../model/production-view.helper.ts'

const friendsFor = (
  me: Uid,
  teammates: readonly Pick<User, 'uid' | 'displayName'>[],
  room: FarmRoomState | null,
  now: number,
) => {
  const players = room?.players ?? {}
  return [
    ...new Map(
      [...Object.values(players), ...teammates].map((friend) => [friend.uid, friend]),
    ).values(),
  ]
    .filter((friend) => friend.uid !== me)
    .map((friend) => ({
      uid: friend.uid,
      displayName: friend.displayName,
      counts: friendActionCounts(players[friend.uid], players[me]?.seat, now),
      hasFarm: Boolean(players[friend.uid]),
    }))
}
const nextActionableFriend = (
  friends: ReturnType<typeof friendsFor>,
  current: Uid,
): Uid | undefined => {
  const ready = friends.filter((friend) => friend.counts.total > 0)
  if (!ready.length) return undefined
  const index = ready.findIndex((friend) => friend.uid === current)
  return ready[(index + 1) % ready.length]?.uid
}
export { friendsFor, nextActionableFriend }
