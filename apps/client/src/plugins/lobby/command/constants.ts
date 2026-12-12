import type { GenerateError } from '@/shared/types.ts'

const ERROR_COPY: Readonly<Record<GenerateError, string>> = {
  NOT_CONFIGURED:
    'Effect generation is not set up on this computer. Set GATHER_T3_GEN_PROJECT in the helper settings, restart the helper, and try again. Your text is kept.',
  HELPER_OUTDATED: 'The local helper is out of date. Pull the latest code and restart it.',
  BUSY: 'Your T3 is already generating one effect. Wait for it to finish.',
  T3_UNAVAILABLE: 'The helper could not reach T3. Check that T3 is running, then retry.',
  T3_NEEDS_INPUT:
    'T3 is waiting for your answer in the generation project. Open T3, answer, then retry.',
  T3_INCOMPLETE: 'T3 did not finish the reply. Check the generation project in T3, then retry.',
  INVALID_REPLY:
    'T3 replied, but not with a usable effect. Try rewording, or check the generation project in T3.',
  TIMEOUT: 'T3 took too long. It may still be running in T3. Retry when it is done.',
  CANCELLED: 'Cancelled. A T3 run that already started may finish in T3.',
  LINK_LOST:
    'Lost the link to T3 while generating. Nothing was played. Check Link to T3 and retry.',
}

const COOLDOWN_COPY = {
  cooldown: 'Effects have a 60 second cooldown. Wait for the timer, then try again.',
  daily: 'Daily effect limit reached. It resets at 00:00 UTC.',
} as const

const COMMAND_MESSAGES = {
  skillCooldown: 'Your next skill is not ready yet. Wait for the timer, then try again.',
  skillSaveRejected:
    'A skill was saved a moment ago, maybe in another tab. Wait for the timer, then try again.',
  skillSaveFailed: 'The skill could not be saved. Check your connection and try again.',
  skillSaved: 'Saved. Press 4 in the lobby to cast it for your teammates.',
  skillDiscarded: 'Discarded. Your skill and your cooldown did not change.',
  sendFailed: 'T3 could not produce a usable effect. Try rewording and retry.',
  shareFailed:
    'Your effect played for you, but it could not be shared. You may have reached the effect limit.',
  hiddenLobby: 'Effects can only play while the lobby is visible.',
  savedToSlot: (key: string) => `Saved to slot ${key}. Press ${key} to play it again.`,
  temporarySlot: (key: string) =>
    `Browser storage is unavailable. Slot ${key} is temporary and will be lost on reload or sign-out.`,
  effectSaveFailed: 'The effect could not be saved. Sign in again and retry.',
} as const

const REPLAY_COPY = {
  empty: (key: string) =>
    `Slot ${key} is empty. Type /ai and a short idea in the chat box to fill it.`,
  busy: 'Wait for your current effect to finish, then try again.',
  cooldown: 'Effects have a 60 second cooldown. Wait for the timer, then try again.',
  daily: 'Daily effect limit reached. It resets at 00:00 UTC.',
  hidden: 'Effects can only play while the lobby is visible.',
  local: 'The effect played for you, but it could not be shared.',
  failed:
    'Your effect played for you, but it could not be shared. You may have reached the effect limit.',
} as const

export { COMMAND_MESSAGES, COOLDOWN_COPY, ERROR_COPY, REPLAY_COPY }
