import { LUNAR_MUTE_STORAGE_KEY } from '../constants.ts'

type FestivalSfxKind = 'win' | 'jackpot' | 'packet'

const SFX_NOTES: Readonly<Record<FestivalSfxKind, readonly number[]>> = {
  win: [523.25, 659.25, 783.99],
  jackpot: [523.25, 659.25, 783.99, 1046.5, 1318.51],
  packet: [587.33, 880, 1174.66],
}

const readFestivalMuted = (): boolean => {
  try {
    return window.localStorage.getItem(LUNAR_MUTE_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

const writeFestivalMuted = (muted: boolean): void => {
  try {
    window.localStorage.setItem(LUNAR_MUTE_STORAGE_KEY, muted ? '1' : '0')
  } catch {
    return
  }
}

const playFestivalSfx = (ref: { current: AudioContext | null }, kind: FestivalSfxKind): void => {
  try {
    if (typeof AudioContext === 'undefined') return
    if (!ref.current) ref.current = new AudioContext()
    const ctx = ref.current
    if (ctx.state === 'suspended') void ctx.resume()
    const start = ctx.currentTime + 0.02
    const notes = SFX_NOTES[kind]
    notes.forEach((freq, index) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      const at = start + index * 0.085
      osc.type = kind === 'jackpot' ? 'triangle' : 'sine'
      osc.frequency.setValueAtTime(freq, at)
      gain.gain.setValueAtTime(0.0001, at)
      gain.gain.exponentialRampToValueAtTime(0.16, at + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.28)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(at)
      osc.stop(at + 0.3)
    })
  } catch {
    return
  }
}

export { playFestivalSfx, readFestivalMuted, writeFestivalMuted }
export type { FestivalSfxKind }
