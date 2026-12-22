import type {
  EightBallRule,
  FoulZone,
  GameVariant,
  RaceTarget,
  TableDifficulty,
} from '@/plugins/games/billiards/model/billiards.types.ts'
import type { CameraView } from './camera-3d.helper.ts'

const ASSIST_LABELS = {
  0: { label: 'Off', hint: 'No aiming guide (Pro)' },
  1: { label: 'L1', hint: 'Cue path, ghost ball, and spin preview' },
  2: { label: 'L2', hint: 'Cue ball and first object ball path' },
  3: { label: 'L3', hint: 'Full table physics preview' },
} as const

const VARIANT_LABELS: Readonly<Record<GameVariant, { label: string; hint: string }>> = {
  '8-ball': { label: '8-Ball', hint: 'Solids vs Stripes, sink the 8-ball last' },
  '9-ball': { label: '9-Ball', hint: 'Hit lowest ball first, sink the 9-ball to win' },
  '6-ball': { label: '6-Ball', hint: 'Fast 6-ball rotation match for quick breaks' },
}

const DIFFICULTY_LABELS: Readonly<Record<TableDifficulty, { label: string; hint: string }>> = {
  casual: { label: 'Casual', hint: 'Forgiving pockets & full assist allowed' },
  club: { label: 'Club', hint: 'Realistic wool cloth, air drag & club pockets' },
  pro: { label: 'Pro', hint: 'Tight tournament pockets & pure eyesight challenge' },
}

const CAMERA_LABELS: Readonly<Record<CameraView, string>> = {
  '3d-eye': '3D Eye',
  '3d-high': '3D High',
  '2d': '2D Top',
}

const FOUL_ZONE_LABELS: Readonly<Record<FoulZone, string>> = {
  anywhere: 'Ball in hand anywhere',
  kitchen: 'Behind head string (Kitchen)',
}

const EIGHT_BALL_RULE_LABELS: Readonly<Record<EightBallRule, string>> = {
  open: 'Any pocket',
  'call-pocket': 'Call 8-ball pocket',
}

const RACE_LABELS: Readonly<Record<RaceTarget, string>> = {
  1: '1 Rack',
  2: 'Race to 2',
  3: 'Race to 3',
}

const VIEW_TEXT = {
  title: 'Pool game',
  practice: 'Practice',
  duel: '2 players',
  online: 'Online',
  newRack: 'New rack',
  nextRack: 'Next rack',
  rules: 'Rules',
  close: 'Done',
  aimHint2D: 'Drag from white ball to aim, or drag felt to fine-pan. Pull cue back to shoot.',
  aimHint3D: 'Drag left/right to aim (Shift = fine). Right-drag down or click Shoot.',
  placeHint: 'Ball in hand: tap the table to place the cue ball.',
  kitchenHint: 'Ball in hand (Kitchen): place behind the head string.',
  callHint: 'Tap a glowing pocket on the table to call your 8-ball shot.',
  waitTurnHint: 'Waiting for opponent to shoot…',
  spectatorHint: 'Spectating live table.',
  rolling: 'Balls rolling…',
  open: 'Open table',
  fineAim: 'Fine',
  jump: 'Jump',
  resetSpinAfter: 'Auto-reset spin',
  keepSpin: 'Keep spin',
  soundOn: 'Sound on',
  soundOff: 'Muted',
  sitHere: 'Sit here',
  leaveSeat: 'Leave',
  startMatch: 'Start match',
  rematch: 'Rematch',
  backToLobby: 'Change rules',
  invite: 'Invite',
  noTeammates: 'No other teammates online right now.',
  hostTag: 'Host',
  waitingOpponent: 'Waiting for a second player to sit down…',
  waitingHostStart: 'Waiting for host to start the match…',
} as const

export {
  ASSIST_LABELS,
  CAMERA_LABELS,
  DIFFICULTY_LABELS,
  EIGHT_BALL_RULE_LABELS,
  FOUL_ZONE_LABELS,
  RACE_LABELS,
  VARIANT_LABELS,
  VIEW_TEXT,
}
