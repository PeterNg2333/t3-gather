import type { User } from '@/kernel/sdk.ts'
import { changeFarm } from '@/plugins/games/qq-farm/actions/farm.service.ts'
import { createProduction } from '@/plugins/games/qq-farm/model/production.catalog.ts'
import { migrateProduction } from '@/plugins/games/qq-farm/model/production-migration.helper.ts'
import { productionFor } from '@/plugins/games/qq-farm/model/production.helper.ts'
import type { FarmAction, FarmRoomState } from '@/plugins/games/qq-farm/model/types.ts'
import { alice, bob, carol, BASE_TIME, seedRoomWithPlayers } from './farm.fixture.ts'
const dave: User = { uid: 'dave', displayName: 'Dave', avatar: { presetId: 'default' } }
const establishedRoom = (): FarmRoomState => {
  const room = seedRoomWithPlayers(alice, bob, carol, dave)
  for (const farm of Object.values(room.players)) {
    farm.level = 30
    farm.pastureProgress = { level: 30, xp: 0 }
    farm.workshopProgress = { level: 30, xp: 0 }
    farm.coins = 10_000_000
    farm.vouchers = 100000
    farm.production = migrateProduction(createProduction(), BASE_TIME)
    farm.production.fodder = 0
    farm.barn.fodder = 1000
  }
  return room
}
const act = (
  room: FarmRoomState,
  action: FarmAction,
  now = BASE_TIME,
  player = alice,
): FarmRoomState => changeFarm(room, action, { player, now })
const stockOf = (room: FarmRoomState, uid = alice.uid, now = BASE_TIME) =>
  productionFor(room.players[uid], now)
export { establishedRoom, act, stockOf, dave }
