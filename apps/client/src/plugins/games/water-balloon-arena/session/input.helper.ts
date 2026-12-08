import type {
  Controls,
  ArenaFrame,
  Input,
  Move,
} from '@/plugins/games/water-balloon-arena/model/arena.dto.ts'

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
    for (const { uid } of players.filter(({ status }) => status !== 'ready')) {
      this.held.delete(uid)
      this.taps.delete(uid)
    }
    const next = new Map<string, Controls>()
    for (const { uid, nextMoveAt } of players.filter(({ status }) => status === 'ready')) {
      const controls = this.take(uid, nextMoveAt <= time)
      if (controls) next.set(uid, controls)
    }
    return next
  }

  private take(uid: string, canTap: boolean): Controls | null {
    const tap = canTap ? this.taps.get(uid) : undefined
    if (tap) this.taps.delete(uid)
    const held = this.held.get(uid)
    if (!held) return tap ? { direction: tap, place: false } : null
    const controls = { direction: held.direction ?? tap ?? null, place: held.place }
    held.place = false
    return controls
  }

  clear() {
    this.held.clear()
    this.taps.clear()
  }
}

export { InputBuffer }
