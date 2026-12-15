import type { AmbientMode } from './channel.types.ts'

type AudioContextCtor = new () => AudioContext

const CHIME_FREQUENCIES: readonly number[] = [523.25, 659.25, 783.99, 987.77, 1046.5]

const safeStopNode = (node: AudioScheduledSourceNode): void => {
  try {
    node.stop()
  } catch {
    return
  }
}

const createPinkNoiseBuffer = (context: AudioContext, seconds: number): AudioBuffer => {
  const sampleCount = Math.max(1, Math.floor(context.sampleRate * seconds))
  const buffer = context.createBuffer(1, sampleCount, context.sampleRate)
  const channel = buffer.getChannelData(0)
  let b0 = 0
  let b1 = 0
  let b2 = 0
  let b3 = 0
  let b4 = 0
  let b5 = 0
  let b6 = 0
  for (let i = 0; i < sampleCount; i += 1) {
    const white = Math.random() * 2 - 1
    b0 = 0.99886 * b0 + white * 0.0555179
    b1 = 0.99332 * b1 + white * 0.0750759
    b2 = 0.969 * b2 + white * 0.153852
    b3 = 0.8665 * b3 + white * 0.3104856
    b4 = 0.55 * b4 + white * 0.5329522
    b5 = -0.7616 * b5 - white * 0.016898
    const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.055
    b6 = white * 0.115926
    channel[i] = Math.max(-1, Math.min(1, pink))
  }
  return buffer
}

class TomatoAudioSynth {
  private context: AudioContext | null = null
  private currentMode: AmbientMode = 'off'
  private activeStops: Array<() => void> = []
  private disposed = false

  get mode(): AmbientMode {
    return this.currentMode
  }

  setMode(mode: AmbientMode): AmbientMode {
    if (this.disposed) return 'off'
    this.stopAmbient()
    this.currentMode = mode
    if (mode === 'off') return 'off'
    const context = this.ensureContext()
    if (!context) {
      this.currentMode = 'off'
      return 'off'
    }
    if (context.state === 'suspended') {
      void context.resume().catch(() => {})
    }
    if (mode === 'rain') {
      this.startRain(context)
    } else if (mode === 'forest') {
      this.startForest(context)
    }
    return this.currentMode
  }

  playCompleteChime(): void {
    if (this.disposed) return
    const context = this.ensureContext()
    if (!context) return
    if (context.state === 'suspended') {
      void context.resume().catch(() => {})
    }
    const baseTime = context.currentTime + 0.02
    for (let index = 0; index < CHIME_FREQUENCIES.length; index += 1) {
      const freq = CHIME_FREQUENCIES[index]
      const startTime = baseTime + index * 0.11
      const duration = index === CHIME_FREQUENCIES.length - 1 ? 0.65 : 0.32
      const osc = context.createOscillator()
      const gain = context.createGain()
      osc.type = index === CHIME_FREQUENCIES.length - 1 ? 'sine' : 'triangle'
      osc.frequency.setValueAtTime(freq, startTime)
      gain.gain.setValueAtTime(0.0001, startTime)
      gain.gain.exponentialRampToValueAtTime(0.11, startTime + 0.025)
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration)
      osc.connect(gain)
      gain.connect(context.destination)
      osc.start(startTime)
      osc.stop(startTime + duration + 0.03)
      osc.onended = () => {
        osc.disconnect()
        gain.disconnect()
      }
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.stopAmbient()
    this.currentMode = 'off'
    const context = this.context
    this.context = null
    if (context && context.state !== 'closed') {
      void context.close().catch(() => {})
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.context) return this.context
    if (typeof globalThis === 'undefined') return null
    const scope = globalThis as typeof globalThis & { webkitAudioContext?: AudioContextCtor }
    const Ctor = scope.AudioContext ?? scope.webkitAudioContext ?? null
    if (!Ctor) return null
    try {
      this.context = new Ctor()
      return this.context
    } catch {
      return null
    }
  }

  private startRain(context: AudioContext): void {
    const source = context.createBufferSource()
    source.buffer = createPinkNoiseBuffer(context, 3)
    source.loop = true

    const bandpass = context.createBiquadFilter()
    bandpass.type = 'bandpass'
    bandpass.frequency.setValueAtTime(920, context.currentTime)
    bandpass.Q.setValueAtTime(0.55, context.currentTime)

    const lowpass = context.createBiquadFilter()
    lowpass.type = 'lowpass'
    lowpass.frequency.setValueAtTime(1850, context.currentTime)

    const master = context.createGain()
    master.gain.setValueAtTime(0.0001, context.currentTime)
    master.gain.linearRampToValueAtTime(0.16, context.currentTime + 0.35)

    source.connect(bandpass)
    bandpass.connect(lowpass)
    lowpass.connect(master)
    master.connect(context.destination)
    source.start()

    this.activeStops.push(() => {
      safeStopNode(source)
      source.disconnect()
      bandpass.disconnect()
      lowpass.disconnect()
      master.disconnect()
    })
  }

  private startForest(context: AudioContext): void {
    const master = context.createGain()
    master.gain.setValueAtTime(0.0001, context.currentTime)
    master.gain.linearRampToValueAtTime(0.12, context.currentTime + 0.45)
    master.connect(context.destination)

    const breeze = context.createBufferSource()
    breeze.buffer = createPinkNoiseBuffer(context, 4)
    breeze.loop = true

    const breezeFilter = context.createBiquadFilter()
    breezeFilter.type = 'lowpass'
    breezeFilter.frequency.setValueAtTime(420, context.currentTime)
    breezeFilter.Q.setValueAtTime(1.1, context.currentTime)

    const lfo = context.createOscillator()
    lfo.type = 'sine'
    lfo.frequency.setValueAtTime(0.14, context.currentTime)
    const lfoGain = context.createGain()
    lfoGain.gain.setValueAtTime(170, context.currentTime)
    lfo.connect(lfoGain)
    lfoGain.connect(breezeFilter.frequency)

    const breezeGain = context.createGain()
    breezeGain.gain.setValueAtTime(0.55, context.currentTime)

    breeze.connect(breezeFilter)
    breezeFilter.connect(breezeGain)
    breezeGain.connect(master)
    breeze.start()
    lfo.start()

    const droneA = context.createOscillator()
    droneA.type = 'sine'
    droneA.frequency.setValueAtTime(174.61, context.currentTime)

    const droneB = context.createOscillator()
    droneB.type = 'triangle'
    droneB.frequency.setValueAtTime(261.63, context.currentTime)

    const droneFilter = context.createBiquadFilter()
    droneFilter.type = 'lowpass'
    droneFilter.frequency.setValueAtTime(520, context.currentTime)

    const droneGain = context.createGain()
    droneGain.gain.setValueAtTime(0.14, context.currentTime)

    droneA.connect(droneFilter)
    droneB.connect(droneFilter)
    droneFilter.connect(droneGain)
    droneGain.connect(master)
    droneA.start()
    droneB.start()

    this.activeStops.push(() => {
      for (const node of [breeze, lfo, droneA, droneB]) {
        safeStopNode(node)
        node.disconnect()
      }
      breezeFilter.disconnect()
      lfoGain.disconnect()
      breezeGain.disconnect()
      droneFilter.disconnect()
      droneGain.disconnect()
      master.disconnect()
    })
  }

  private stopAmbient(): void {
    const stops = this.activeStops
    this.activeStops = []
    for (const stop of stops) {
      stop()
    }
  }
}

export { TomatoAudioSynth }
