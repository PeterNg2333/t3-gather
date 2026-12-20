const RULE_TEXT = {
  breakPrompt: 'Break! Aim at the rack and shoot.',
  scratch: 'Scratch: the cue ball went in',
  noHit: 'Foul: the cue ball hit nothing',
  wrongFirst: 'Foul: wrong ball hit first',
  noRail: 'Foul: no ball reached a cushion after contact',
  eightLoss: 'The 8-ball went in too early. Game over.',
  win: (name: string) => `${name} sinks the 8-ball and wins!`,
  cleared: (shots: number) => `Table cleared in ${shots} shots.`,
  practiceNext: (left: number) => `${left} balls left.`,
  foul: (reason: string, name: string) => `${reason}. ${name} has ball in hand.`,
  next: (name: string, again: boolean) => (again ? `${name} shoots again.` : `${name} to shoot.`),
} as const

export { RULE_TEXT }
