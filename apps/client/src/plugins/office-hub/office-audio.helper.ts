import { OFFICE_HUB_CONFIG } from './constants.ts'

interface WebkitAudioGlobal {
  AudioContext?: typeof AudioContext
  webkitAudioContext?: typeof AudioContext
}

let sharedContext: AudioContext | null = null
let memoryMuted: boolean | null = null

const getMuted = (): boolean => {
  try {
    const storage = globalThis.localStorage
    if (!storage || typeof storage.getItem !== 'function') return memoryMuted ?? false
    const value = storage.getItem(OFFICE_HUB_CONFIG.storageKeys.muted)
    if (value !== null) {
      memoryMuted = value === '1'
      return memoryMuted
    }
  } catch {
    return memoryMuted ?? false
  }
  return memoryMuted ?? false
}

const setMuted = (muted: boolean): void => {
  memoryMuted = muted
  try {
    const storage = globalThis.localStorage
    if (storage && typeof storage.setItem === 'function') {
      storage.setItem(OFFICE_HUB_CONFIG.storageKeys.muted, muted ? '1' : '0')
    }
  } catch {
    return
  }
}

const getAudioContext = (): AudioContext | null => {
  try {
    if (sharedContext && sharedContext.state !== 'closed') {
      if (sharedContext.state === 'suspended') void sharedContext.resume().catch(() => {})
      return sharedContext
    }
    const audioGlobal = globalThis as unknown as WebkitAudioGlobal
    const AudioCtor = audioGlobal.AudioContext ?? audioGlobal.webkitAudioContext
    if (!AudioCtor) return null
    sharedContext = new AudioCtor()
    if (sharedContext.state === 'suspended') void sharedContext.resume().catch(() => {})
    return sharedContext
  } catch {
    return null
  }
}

const playTone = (
  ctx: AudioContext,
  frequency: number,
  type: OscillatorType,
  startOffsetSec: number,
  durationSec: number,
  peakGain: number,
): void => {
  const startTime = ctx.currentTime + startOffsetSec
  const stopTime = startTime + durationSec
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(frequency, startTime)
  gain.gain.setValueAtTime(0.0001, startTime)
  gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.012)
  gain.gain.exponentialRampToValueAtTime(0.0001, stopTime)
  osc.connect(gain)
  gain.connect(ctx.destination)
  osc.start(startTime)
  osc.stop(stopTime + 0.02)
}

const playBellChime = (): void => {
  if (getMuted()) return
  try {
    const ctx = getAudioContext()
    if (!ctx) return
    playTone(ctx, 1046.5, 'sine', 0, 0.85, 0.14)
    playTone(ctx, 1318.5, 'triangle', 0.03, 0.75, 0.09)
    playTone(ctx, 1568.0, 'sine', 0.06, 0.9, 0.11)
    playTone(ctx, 2093.0, 'sine', 0.09, 0.7, 0.06)
  } catch {
    return
  }
}

const playRouletteTick = (): void => {
  if (getMuted()) return
  try {
    const ctx = getAudioContext()
    if (!ctx) return
    playTone(ctx, 980, 'triangle', 0, 0.035, 0.06)
  } catch {
    return
  }
}

const playRouletteFanfare = (): void => {
  if (getMuted()) return
  try {
    const ctx = getAudioContext()
    if (!ctx) return
    playTone(ctx, 523.25, 'triangle', 0, 0.2, 0.1)
    playTone(ctx, 659.25, 'triangle', 0.09, 0.2, 0.1)
    playTone(ctx, 783.99, 'triangle', 0.18, 0.25, 0.11)
    playTone(ctx, 1046.5, 'sine', 0.27, 0.55, 0.14)
  } catch {
    return
  }
}

export { getMuted, playBellChime, playRouletteFanfare, playRouletteTick, setMuted }
