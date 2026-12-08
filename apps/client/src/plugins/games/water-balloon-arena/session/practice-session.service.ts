import type { ArenaFrame, Input } from '@/plugins/games/water-balloon-arena/model/arena.dto.ts'
import { advance, createFrame } from '@/plugins/games/water-balloon-arena/model/arena.reducer.ts'
import {
  BOT_PLAN_MS,
  COMPUTER_UID,
  planBot,
} from '@/plugins/games/water-balloon-arena/model/bot.helper.ts'
import { FRAME_MS } from '@/plugins/games/water-balloon-arena/model/constants.ts'
import { InputBuffer } from './input.helper.ts'

class PracticeSession {
  private readonly input = new InputBuffer()
  private timer: ReturnType<typeof setInterval> | null = null
  private frame: ArenaFrame

  constructor(
    private readonly player: { uid: string; name: string },
    private readonly receive: (frame: ArenaFrame) => void,
  ) {
    this.frame = createFrame([player, { uid: COMPUTER_UID, name: 'Computer' }])
  }

  start() {
    const start = performance.now()
    let plannedAt = -BOT_PLAN_MS
    const tick = () => {
      const elapsed = Math.round(performance.now() - start)
      if (elapsed - plannedAt >= BOT_PLAN_MS) {
        plannedAt = elapsed
        const plan = planBot(this.frame)
        this.input.record(COMPUTER_UID, { kind: 'move', direction: plan.direction })
        if (plan.place) this.input.record(COMPUTER_UID, { kind: 'place' })
      }
      this.frame = advance(this.frame, elapsed, this.input.consume(this.frame.players, elapsed))
      this.receive(this.frame)
      if (this.frame.result) this.stop()
    }
    this.timer = setInterval(tick, FRAME_MS)
    tick()
  }

  send(input: Input) {
    if (!this.frame.result) this.input.record(this.player.uid, input)
  }

  stop() {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    this.input.clear()
  }
}

export { PracticeSession }
