import type { GameRuntimeContext, User } from '@/kernel/sdk.ts'
import type { FarmChannel, FarmUiSnapshot } from './channel.types.ts'
import { readFarmLocale } from '@/plugins/games/qq-farm/model/locale.helper.ts'

const createFarmSnapshot = (runtime: GameRuntimeContext<FarmChannel>): FarmUiSnapshot => {
  const ownerId = runtime.location.playerId ?? runtime.me.uid
  return {
    locale: readFarmLocale(),
    roomState: null,
    farmSeats: null,
    findingFriend: false,
    ownerId,
    selectedTool: ownerId === runtime.me.uid ? 'smart' : 'steal',
    selectedSeed: 'radish',
    busy: false,
    ready: false,
    fieldReady: false,
    entryReady: false,
    entrySummary: null,
    statusMessage: 'Opening Farm...',
    statusTone: 'info',
  }
}

const farmOwnerName = (snapshot: FarmUiSnapshot, teammates: readonly User[], me: User): string => {
  if (snapshot.ownerId === me.uid) return me.displayName
  return (
    snapshot.roomState?.players[snapshot.ownerId]?.displayName ??
    teammates.find((mate) => mate.uid === snapshot.ownerId)?.displayName ??
    'Teammate'
  )
}

export { createFarmSnapshot, farmOwnerName }
