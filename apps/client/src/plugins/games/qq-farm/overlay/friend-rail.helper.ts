import type { Uid, User } from '@/kernel/sdk.ts'
import type { FarmRoomState } from '../model/types.ts'
import { friendActionCounts } from '../model/production-view.helper.ts'

const friendsFor = (
  me: Uid,
  teammates: readonly Pick<User, 'uid' | 'displayName'>[],
  room: FarmRoomState | null,
  now: number,
  seats: Readonly<Record<Uid, number>> | null = room
    ? Object.fromEntries(Object.values(room.players).map((farm) => [farm.uid, farm.seat]))
    : null,
) => {
  const players = room?.players ?? {}
  return [
    ...new Map(
      [
        ...Object.keys(seats ?? {}).map((uid) => ({ uid, displayName: 'Teammate' })),
        ...Object.values(players),
        ...teammates,
      ].map((friend) => [friend.uid, friend]),
    ).values(),
  ]
    .filter((friend) => friend.uid !== me)
    .map((friend) => ({
      uid: friend.uid,
      displayName: friend.displayName,
      counts: players[friend.uid]
        ? friendActionCounts(players[friend.uid], players[me]?.seat, now)
        : null,
      hasFarm: seats === null ? null : Object.hasOwn(seats, friend.uid),
    }))
}
const nextActionableFriend = (
  friends: ReturnType<typeof friendsFor>,
  current: Uid,
): Uid | undefined => {
  const ready = friends.filter((friend) => (friend.counts?.total ?? 0) > 0)
  if (!ready.length) return undefined
  const index = ready.findIndex((friend) => friend.uid === current)
  return ready[(index + 1) % ready.length]?.uid
}
export { friendsFor, nextActionableFriend }
