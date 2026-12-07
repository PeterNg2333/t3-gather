import { T3_TIME_CONFIG } from '@/plugins/games/qq-farm/model/constants.ts'
import { formatDurationShort } from '@/plugins/games/qq-farm/model/format.helper.ts'
import { settleT3TimeAccrual } from '@/plugins/games/qq-farm/model/t3-time.helper.ts'
import type { FarmActionFeedback } from '@/plugins/games/qq-farm/model/types.ts'
import { appendLog } from './ledger.helper.ts'
import type { FarmActionHandlers } from './types.ts'

const WELCOME: FarmActionFeedback = { message: 'Welcome to Farm!', tone: 'info', silent: true }

const voucherLabel = (count: number): string => `T3 Voucher${count > 1 ? 's' : ''}`

const T3_HANDLERS: FarmActionHandlers<'join' | 't3-heartbeat' | 'claim-t3-vouchers'> = {
  join: () => ({ ...WELCOME }),
  't3-heartbeat': ({ self, now }, observation) => {
    const { credited } = settleT3TimeAccrual(self, now, observation.intervals)
    return {
      message:
        credited > 0
          ? `T3 Online Reward: +${credited} ${voucherLabel(credited)}!`
          : 'T3 online time synced.',
      tone: credited > 0 ? 'success' : 'info',
      silent: credited === 0,
    }
  },
  'claim-t3-vouchers': ({ self, player, now }, action) => {
    const { credited, dailyCapped, remainingToNextMs } = settleT3TimeAccrual(
      self,
      now,
      action.intervals,
    )
    if (credited > 0) {
      appendLog(
        self,
        now,
        't3-voucher',
        player,
        `Claimed +${credited} T3 Vouchers from active T3 online time.`,
      )
      return { message: `Claimed +${credited} ${voucherLabel(credited)}!`, tone: 'success' }
    }
    if (dailyCapped) {
      return {
        message: `Daily T3 Voucher cap (${T3_TIME_CONFIG.maxDailyVouchers}) reached for today.`,
        tone: 'info',
      }
    }
    return {
      message: `Next T3 Voucher ready in ${formatDurationShort(remainingToNextMs)} (${T3_TIME_CONFIG.vouchersPerHour}/hr).`,
      tone: 'info',
    }
  },
}

export { T3_HANDLERS }
