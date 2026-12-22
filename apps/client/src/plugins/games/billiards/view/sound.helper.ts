import type { SimEvent } from '@/plugins/games/billiards/model/billiards.types.ts'
import { SIMULATION } from '@/plugins/games/billiards/model/constants.ts'

const MAX_SCHEDULED_EVENTS = 28
const MIN_GAP_SECONDS = 0.025

let sharedContext: AudioContext | null = null

const audioContext = (): AudioContext | null => {
  if (typeof globalThis.AudioContext !== 'function') return null
  if (!sharedContext) sharedContext = new globalThis.AudioContext()
  if (sharedContext.state === 'suspended') void sharedContext.resume().catch(() => undefined)
  return sharedContext
}

const scheduleTone = (
  ctx: AudioContext,
  when: number,
  options: { startHz: number; endHz: number; duration: number; gain: number; type: OscillatorType },
): void => {
  const osc = ctx.createOscillator()
  const amp = ctx.createGain()
  osc.type = options.type
  osc.frequency.setValueAtTime(options.startHz, when)
  osc.frequency.exponentialRampToValueAtTime(options.endHz, when + options.duration)
  amp.gain.setValueAtTime(options.gain, when)
  amp.gain.exponentialRampToValueAtTime(0.0008, when + options.duration)
  osc.connect(amp)
  amp.connect(ctx.destination)
  osc.start(when)
  osc.stop(when + options.duration + 0.01)
}

const scheduleCueStrike = (ctx: AudioContext, when: number, powerFraction: number): void => {
  const level = 0.08 + 0.16 * Math.min(1, Math.max(0.1, powerFraction))
  scheduleTone(ctx, when, {
    startHz: 1150,
    endHz: 260,
    duration: 0.045,
    gain: level,
    type: 'triangle',
  })
}

const scheduleEventSound = (ctx: AudioContext, event: SimEvent, when: number): void => {
  if (event.kind === 'ball') {
    scheduleTone(ctx, when, {
      startHz: 2600,
      endHz: 950,
      duration: 0.032,
      gain: 0.14,
      type: 'triangle',
    })
    return
  }
  if (event.kind === 'cushion') {
    scheduleTone(ctx, when, {
      startHz: 210,
      endHz: 75,
      duration: 0.06,
      gain: 0.12,
      type: 'sine',
    })
    return
  }
  scheduleTone(ctx, when, {
    startHz: 320,
    endHz: 110,
    duration: 0.14,
    gain: 0.18,
    type: 'sine',
  })
}

const playShotAudio = (
  events: readonly SimEvent[],
  powerFraction: number,
  muted: boolean,
): void => {
  if (muted) return
  const ctx = audioContext()
  if (!ctx) return
  const base = ctx.currentTime + 0.01
  scheduleCueStrike(ctx, base, powerFraction)
  let scheduled = 0
  let lastBallAt = -1
  let lastRailAt = -1
  for (const event of events) {
    if (scheduled >= MAX_SCHEDULED_EVENTS) break
    const offset = event.step * SIMULATION.stepSeconds
    if (event.kind === 'ball' && offset - lastBallAt < MIN_GAP_SECONDS) continue
    if (event.kind === 'cushion' && offset - lastRailAt < MIN_GAP_SECONDS) continue
    if (event.kind === 'ball') lastBallAt = offset
    if (event.kind === 'cushion') lastRailAt = offset
    scheduleEventSound(ctx, event, base + offset)
    scheduled += 1
  }
}

export { playShotAudio }
