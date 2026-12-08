import type {
  ArenaFrame,
  Input,
  Seat,
} from '@/plugins/games/water-balloon-arena/model/arena.dto.ts'
import {
  BOT_PLAN_MS,
  COMPUTER_UID,
  planBot,
} from '@/plugins/games/water-balloon-arena/model/bot.helper.ts'
import { MatchLoop } from './match-loop.service.ts'

class PracticeSession {
  private readonly loop: MatchLoop
  private plannedAt = -BOT_PLAN_MS

  constructor(
    private readonly player: Seat,
    receive: (frame: ArenaFrame) => void,
  ) {
    this.loop = new MatchLoop([player, { uid: COMPUTER_UID, name: 'Computer' }], {
      beforeTick: (frame, elapsed) => {
        if (elapsed - this.plannedAt >= BOT_PLAN_MS) this.planComputer(frame, elapsed)
        return true
      },
      onFrame: receive,
    })
  }

  private planComputer(frame: ArenaFrame, elapsed: number) {
    this.plannedAt = elapsed
    const plan = planBot(frame)
    this.loop.record(COMPUTER_UID, { kind: 'move', direction: plan.direction })
    if (plan.place) this.loop.record(COMPUTER_UID, { kind: 'place' })
  }

  start() {
    this.plannedAt = -BOT_PLAN_MS
    this.loop.start()
  }

  send(input: Input) {
    this.loop.record(this.player.uid, input)
  }

  stop() {
    this.loop.stop()
  }
}

export { PracticeSession }
