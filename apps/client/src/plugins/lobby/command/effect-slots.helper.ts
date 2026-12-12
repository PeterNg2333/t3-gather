import type { KernelContext } from '@/kernel/sdk.ts'
import type { EffectSpec } from '@/shared/lobby/fx/fx.types.ts'
import type { ReplayOutcome } from './fx-command.service.ts'
import { REPLAY_COPY } from './constants.ts'
import { hotkeyOf, type SavedSlots } from '@/plugins/lobby/fx/saved-effects.service.ts'

interface EffectReplayer {
  replay(spec: EffectSpec): Promise<ReplayOutcome>
}

interface SavedSlotsReader {
  slots(): SavedSlots
}

const replaySavedEffect = async (
  ctx: Pick<KernelContext, 'host'>,
  saved: SavedSlotsReader,
  replayer: EffectReplayer,
  index: number,
): Promise<ReplayOutcome | 'empty'> => {
  const slot = saved.slots()[index]
  if (!slot) {
    ctx.host.toast(REPLAY_COPY.empty(hotkeyOf(index)))
    return 'empty'
  }
  const outcome = await replayer.replay(slot.spec)
  if (outcome !== 'shared') ctx.host.toast(REPLAY_COPY[outcome])
  return outcome
}

export { replaySavedEffect }
