import type { FoulZone } from './billiards.types.ts'

const RULE_TEXT = {
  breakPrompt: 'Break! Aim at the rack and shoot.',
  scratch: 'Scratch: the cue ball left play',
  offTable: 'Foul: a ball left the table',
  noHit: 'Foul: the cue ball hit nothing',
  wrongFirst: 'Foul: wrong ball hit first',
  wrongLowest: (target: number) => `Foul: must hit the ${target}-ball first`,
  noRail: 'Foul: no ball reached a cushion after contact',
  eightLoss: 'The 8-ball went in too early. Game over.',
  eightWrongPocket: 'The 8-ball dropped in an uncalled pocket.',
  win: (name: string) => `${name} sinks the 8-ball and wins!`,
  winMoney: (name: string, ball: number) => `${name} sinks the ${ball}-ball and wins!`,
  rackWin: (name: string, score: string) =>
    `${name} wins the rack (${score}). Ready for next rack!`,
  matchWin: (name: string, score: string) => `${name} wins the match ${score}!`,
  cleared: (shots: number) => `Table cleared in ${shots} shots.`,
  practiceNext: (left: number) => `${left} balls left.`,
  foul: (reason: string, name: string, zone: FoulZone = 'anywhere') =>
    zone === 'kitchen'
      ? `${reason}. ${name} has ball in hand behind the head string.`
      : `${reason}. ${name} has ball in hand.`,
  next: (name: string, again: boolean) => (again ? `${name} shoots again.` : `${name} to shoot.`),
  callPrompt: (name: string) => `${name} is on the 8-ball. Tap a pocket to call your shot.`,
  pocketCalled: (pocketName: string) => `8-ball called for ${pocketName}.`,
} as const

const POCKET_NAMES: readonly string[] = [
  'Bottom-left corner',
  'Bottom side',
  'Bottom-right corner',
  'Top-left corner',
  'Top side',
  'Top-right corner',
]

export { POCKET_NAMES, RULE_TEXT }
