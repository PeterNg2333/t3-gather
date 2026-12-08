import type {
  ArenaFrame,
  Input,
  Move,
} from '@/plugins/games/water-balloon-arena/model/arena.dto.ts'
import type { Controls } from '@/plugins/games/water-balloon-arena/model/arena.reducer.ts'

class InputBuffer {
  private readonly held = new Map<string, Controls>()
  private readonly taps = new Map<string, Move>()

  record(uid: string, input: Input) {
    const controls = this.held.get(uid) ?? { direction: null, place: false }
    if (input.kind === 'move') {
      if (input.direction && input.direction !== controls.direction)
        this.taps.set(uid, input.direction)
      controls.direction = input.direction
    } else {
      controls.place = true
    }
    this.held.set(uid, controls)
  }

  consume(players: ArenaFrame['players'], time: number): Map<string, Controls> {
    const next = new Map<string, Controls>()
    for (const { uid, nextMoveAt, status } of players) {
      if (status !== 'ready') {
        this.held.delete(uid)
        this.taps.delete(uid)
        continue
      }
      const controls = this.held.get(uid)
      const tap = nextMoveAt <= time ? this.taps.get(uid) : undefined
      if (controls || tap) {
        next.set(uid, {
          direction: controls?.direction ?? tap ?? null,
          place: controls?.place ?? false,
        })
      }
      if (tap) this.taps.delete(uid)
      if (controls) controls.place = false
    }
    return next
  }

  clear() {
    this.held.clear()
    this.taps.clear()
  }
}

export { InputBuffer }
