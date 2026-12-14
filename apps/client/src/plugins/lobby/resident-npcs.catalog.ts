import type { AvatarSpec, GridPosition } from '@/kernel/sdk.ts'

interface ResidentNpc {
  id: string
  name: string
  nickname?: string
  role: string
  avatar: AvatarSpec
  color: number
  route: readonly GridPosition[]
  lines: readonly string[]
}

const RESIDENT_RULES = {
  prefix: 'resident-npc:',
  speed: 1.4,
  pauseMs: 2200,
  frameMs: 180,
  talkRadius: 2.5,
  hitRadius: 0.7,
  bubbleMs: 4500,
  modalId: 'resident-npc-dialog',
} as const

const RESIDENT_NPCS: readonly ResidentNpc[] = [
  {
    id: 'resident-npc:peter',
    name: 'PeterNg2333',
    role: 'Builder',
    avatar: { presetId: 'avatar-1' },
    color: 0xffcf66,
    route: [
      { x: 20, y: 17 },
      { x: 22, y: 17 },
      { x: 22, y: 20 },
      { x: 20, y: 20 },
    ],
    lines: [
      'I used to be a statue. The walking upgrade was worth it.',
      'My code has no bugs. Just surprise campus activities.',
      'The fountain accepts wishes. The payment button accepts absolutely nothing.',
      'I am on my daily stand-up. Literally.',
    ],
  },
  {
    id: 'resident-npc:mongzy',
    name: 'mongzy0223',
    role: 'Contributor',
    avatar: { presetId: 'avatar-2' },
    color: 0x83e5ff,
    route: [
      { x: 25, y: 17 },
      { x: 28, y: 17 },
      { x: 28, y: 20 },
      { x: 25, y: 20 },
    ],
    lines: [
      'Welcome! I am the NPC edition. The real me gets lunch breaks.',
      'I walk in circles so the loading spinner does not have to.',
      'Campus tip: talk to people. Even the suspiciously colorful ones.',
      'I checked all four seasons. Still no season for fixing Friday deploys.',
    ],
  },
  {
    id: 'resident-npc:simpo',
    name: 'SChiu-project',
    nickname: 'Simpo',
    role: 'Contributor',
    avatar: { presetId: 'avatar-3' },
    color: 0xdcb1ff,
    route: [
      { x: 22, y: 22 },
      { x: 24, y: 22 },
      { x: 24, y: 23 },
      { x: 22, y: 23 },
    ],
    lines: [
      'I used to be a statue by the Art workshop. Now I test spells on the way to the Arena.',
      'Try /skill in chat to design a move. Press 4 in the Arena to cast it.',
      'My first snow spell turned the fountain into a giant slushie.',
      'The Arena is just south of here. If you fall, count to three!',
    ],
  },
]

export { RESIDENT_NPCS, RESIDENT_RULES }
export type { ResidentNpc }
