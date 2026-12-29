interface RadioPreset {
  readonly id: string
  readonly title: string
  readonly vibe: string
  readonly durationLabel: string
  readonly bpm: number
  readonly wave: OscillatorType
  readonly chords: readonly (readonly number[])[]
}

const RADIO_PRESETS: readonly RadioPreset[] = [
  {
    id: 'midnight-lofi',
    title: 'Midnight Lo-Fi Café',
    vibe: 'Warm & Cozy',
    durationLabel: 'Loop',
    bpm: 74,
    wave: 'triangle',
    chords: [
      [261.63, 329.63, 392.0, 493.88],
      [220.0, 261.63, 329.63, 392.0],
      [174.61, 220.0, 261.63, 329.63],
      [196.0, 246.94, 293.66, 392.0],
    ],
  },
  {
    id: 'ghibli-piano',
    title: 'Sunlit Campus Piano',
    vibe: 'Gentle',
    durationLabel: 'Loop',
    bpm: 82,
    wave: 'sine',
    chords: [
      [293.66, 369.99, 440.0, 554.37],
      [246.94, 293.66, 369.99, 440.0],
      [196.0, 246.94, 293.66, 369.99],
      [220.0, 277.18, 329.63, 440.0],
    ],
  },
  {
    id: 'rainy-jazz',
    title: 'Rainy Café Jazz',
    vibe: 'Chill',
    durationLabel: 'Loop',
    bpm: 68,
    wave: 'triangle',
    chords: [
      [233.08, 293.66, 349.23, 440.0],
      [196.0, 233.08, 293.66, 349.23],
      [261.63, 311.13, 392.0, 466.16],
      [174.61, 220.0, 261.63, 311.13],
    ],
  },
  {
    id: 'pixel-sprint',
    title: '8-Bit Focus Sprint',
    vibe: 'Upbeat',
    durationLabel: 'Loop',
    bpm: 108,
    wave: 'square',
    chords: [
      [261.63, 329.63, 392.0],
      [293.66, 349.23, 440.0],
      [246.94, 293.66, 392.0],
      [220.0, 261.63, 329.63],
    ],
  },
]

const RADIO_PRESET_IDS: readonly string[] = RADIO_PRESETS.map((preset) => preset.id)

const findPreset = (id: string): RadioPreset =>
  RADIO_PRESETS.find((preset) => preset.id === id) ?? RADIO_PRESETS[0]!

const nextPresetAfter = (currentId: string | null): RadioPreset => {
  if (!currentId) return RADIO_PRESETS[0]!
  const index = RADIO_PRESETS.findIndex((preset) => preset.id === currentId)
  if (index < 0) return RADIO_PRESETS[0]!
  return RADIO_PRESETS[(index + 1) % RADIO_PRESETS.length]!
}

export { RADIO_PRESETS, RADIO_PRESET_IDS, findPreset, nextPresetAfter }
export type { RadioPreset }
