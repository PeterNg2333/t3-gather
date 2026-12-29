import { OFFICE_RADIO_MAX_VOLUME, OFFICE_RADIO_YOUTUBE_ORIGIN } from './constants.ts'
import type { RadioPreset } from './radio.catalog.ts'

interface PresetPlayerHandle {
  update(preset: RadioPreset | null, active: boolean, volume: number): void
  playShoutChime(volume: number): void
  dispose(): void
}

const clampGain = (volume: number, scale: number): number => {
  const normalized =
    Math.min(Math.max(volume, 0), OFFICE_RADIO_MAX_VOLUME) / OFFICE_RADIO_MAX_VOLUME
  return Math.max(0.0001, normalized * scale)
}

const scheduleChord = (
  ctx: AudioContext,
  preset: RadioPreset,
  chordIndex: number,
  volume: number,
): void => {
  const chord = preset.chords[chordIndex % preset.chords.length]
  if (!chord) return
  const beatSeconds = 60 / preset.bpm
  const duration = beatSeconds * 2
  const start = ctx.currentTime + 0.03
  const peak = clampGain(volume, 0.055)
  for (const frequency of chord) {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = preset.wave
    osc.frequency.setValueAtTime(frequency, start)
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(peak, start + 0.08)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(start)
    osc.stop(start + duration + 0.05)
  }
}

const createPresetAudioPlayer = (): PresetPlayerHandle => {
  let ctx: AudioContext | null = null
  let timer: ReturnType<typeof setInterval> | null = null
  let activePreset: RadioPreset | null = null
  let currentVolume = 65
  let chordIndex = 0

  const ensureContext = (): AudioContext | null => {
    if (typeof AudioContext === 'undefined') return null
    if (!ctx) ctx = new AudioContext()
    if (ctx.state === 'suspended') void ctx.resume()
    return ctx
  }

  const stopTimer = (): void => {
    if (timer !== null) {
      clearInterval(timer)
      timer = null
    }
  }

  const startLoop = (preset: RadioPreset): void => {
    stopTimer()
    const audio = ensureContext()
    if (!audio) return
    const stepMs = Math.round((60 / preset.bpm) * 2 * 1000)
    scheduleChord(audio, preset, chordIndex, currentVolume)
    chordIndex += 1
    timer = setInterval(() => {
      if (!activePreset) return
      const running = ensureContext()
      if (!running) return
      scheduleChord(running, activePreset, chordIndex, currentVolume)
      chordIndex += 1
    }, stepMs)
  }

  return {
    update: (preset, active, volume) => {
      currentVolume = volume
      if (!active || !preset) {
        activePreset = null
        stopTimer()
        return
      }
      if (activePreset?.id === preset.id && timer !== null) return
      activePreset = preset
      chordIndex = 0
      startLoop(preset)
    },
    playShoutChime: (volume) => {
      const audio = ensureContext()
      if (!audio) return
      const start = audio.currentTime + 0.02
      const peak = clampGain(volume, 0.12)
      const notes = [587.33, 880]
      notes.forEach((freq, idx) => {
        const osc = audio.createOscillator()
        const gain = audio.createGain()
        const at = start + idx * 0.11
        osc.type = 'sine'
        osc.frequency.setValueAtTime(freq, at)
        gain.gain.setValueAtTime(0.0001, at)
        gain.gain.exponentialRampToValueAtTime(peak, at + 0.015)
        gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.24)
        osc.connect(gain)
        gain.connect(audio.destination)
        osc.start(at)
        osc.stop(at + 0.26)
      })
    },
    dispose: () => {
      activePreset = null
      stopTimer()
      if (ctx) {
        void ctx.close().catch(() => undefined)
        ctx = null
      }
    },
  }
}

const postYouTubeCommand = (
  iframe: HTMLIFrameElement | null,
  func: 'playVideo' | 'pauseVideo' | 'setVolume',
  args: readonly (number | string)[] = [],
): void => {
  iframe?.contentWindow?.postMessage(
    JSON.stringify({ event: 'command', func, args }),
    OFFICE_RADIO_YOUTUBE_ORIGIN,
  )
}

const registerYouTubeListener = (iframe: HTMLIFrameElement | null): void => {
  iframe?.contentWindow?.postMessage(
    JSON.stringify({ event: 'listening' }),
    OFFICE_RADIO_YOUTUBE_ORIGIN,
  )
}

const isYouTubeEndedMessage = (event: MessageEvent): boolean => {
  if (event.origin !== OFFICE_RADIO_YOUTUBE_ORIGIN || typeof event.data !== 'string') return false
  try {
    const parsed: unknown = JSON.parse(event.data)
    if (typeof parsed !== 'object' || parsed === null) return false
    const record = parsed as Record<string, unknown>
    if (record.event === 'onStateChange' && record.info === 0) return true
    if (
      record.event === 'infoDelivery' &&
      typeof record.info === 'object' &&
      record.info !== null &&
      (record.info as Record<string, unknown>).playerState === 0
    ) {
      return true
    }
    return false
  } catch {
    return false
  }
}

export {
  createPresetAudioPlayer,
  isYouTubeEndedMessage,
  postYouTubeCommand,
  registerYouTubeListener,
}
export type { PresetPlayerHandle }
