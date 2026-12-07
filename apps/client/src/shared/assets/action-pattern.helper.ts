const AVATAR_ACTIONS = ['idle', 'walk', 'interact', 'farm', 'celebrate'] as const
type AvatarAction = (typeof AVATAR_ACTIONS)[number]
const ACTION_PATTERN = { columns: 4, rows: 5, frameSize: 64, width: 256, height: 320 } as const

const actionName = (action: string | undefined, moving = false): AvatarAction => {
  if (moving || action === 'walk') return 'walk'
  if (action === 'farm' || action === 'watering' || action === 'farming' || action === 'working')
    return 'farm'
  if (action === 'celebrate' || action === 'celebrating' || action === 'waving') return 'celebrate'
  if (action && action !== 'idle') return 'interact'
  return 'idle'
}

const actionFrame = (action: AvatarAction, time: number): number =>
  AVATAR_ACTIONS.indexOf(action) * ACTION_PATTERN.columns +
  (Math.floor(Math.max(0, time) / (action === 'idle' ? 260 : 140)) % ACTION_PATTERN.columns)

const poseForPhase = (action: AvatarAction, phase: number) => {
  return {
    x: action === 'farm' || action === 'interact' ? phase * 1.5 : 0,
    y: action === 'celebrate' ? -Math.abs(phase) * 6 : action === 'walk' ? -Math.abs(phase) * 2 : 0,
    scaleY: action === 'idle' ? 1 + phase * 0.015 : action === 'farm' ? 0.94 + phase * 0.04 : 1,
    angle: action === 'celebrate' ? phase * 6 : action === 'interact' ? phase * 3 : 0,
  }
}
const avatarPose = (action: AvatarAction, time: number) =>
  poseForPhase(action, Math.sin(time / (action === 'idle' ? 600 : 130)))
const avatarFramePose = (action: AvatarAction, frame: number) =>
  poseForPhase(action, Math.sin((frame * Math.PI) / 2))

const NANO_BANANA_AVATAR_PROMPT = `Create a clean, cute top-down pixel-art game character for a warm social game. Keep the full body, outfit, face, proportions and palette consistent. Transparent background, crisp pixel edges, no text, no shadows outside the character, no cropping. For an outfit portrait: one centered, front-facing character in a 64 x 64 pixel square. For an optional action sheet: exactly 256 x 320 pixels, a grid of 4 columns and 5 rows, each cell 64 x 64 pixels. Keep the character within a 32 x 48 pixel area, centered at x=32, with feet aligned at y=58 inside every cell. Rows from top to bottom: idle breathing, walking, interacting with a pet, farming with a watering can, celebrating. Each row has four consecutive looping animation frames from left to right. No borders, labels, spacing or extra frames. Export a transparent PNG. If the tool changes the pixel dimensions, resize to exactly 256 x 320 before import; keep file size small.`

export {
  ACTION_PATTERN,
  AVATAR_ACTIONS,
  NANO_BANANA_AVATAR_PROMPT,
  actionName,
  actionFrame,
  avatarPose,
  avatarFramePose,
}
export type { AvatarAction }
