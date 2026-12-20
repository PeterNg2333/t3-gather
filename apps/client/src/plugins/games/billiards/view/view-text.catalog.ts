const ASSIST_LABELS = {
  0: { label: 'Off', hint: 'No aiming guide' },
  1: { label: 'L1', hint: 'Cue ball path up to the first ball it hits' },
  2: { label: 'L2', hint: 'Cue ball and the first ball it hits' },
  3: { label: 'L3', hint: 'Every ball that moves' },
} as const

const VIEW_TEXT = {
  title: 'Pool game',
  practice: 'Practice',
  duel: '2 players',
  newRack: 'New rack',
  aimHint: 'Drag on the table to aim. Pick spin on the cue ball, set power, then shoot.',
  placeHint: 'Ball in hand: tap the table to place the cue ball.',
  rolling: 'Balls rolling…',
  open: 'Open table',
} as const

export { ASSIST_LABELS, VIEW_TEXT }
