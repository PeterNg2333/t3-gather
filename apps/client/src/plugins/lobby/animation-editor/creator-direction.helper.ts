import type { AppearanceManifest } from '@/shared/assets/appearance-package.dto.ts'
import { CREATOR_ACTIONS, CREATOR_FACINGS } from './creator-draft.contract.ts'

const actionLabels = { idle: 'Stand', walk: 'Walk', run: 'Run', sit: 'Sit', typing: 'Type' }
const directionLabels = { down: 'Front', up: 'Back', right: 'Right side', left: 'Left side' }

const completeAppearanceDirections = (
  clips: AppearanceManifest['clips'],
): AppearanceManifest['clips'] => {
  const completed: AppearanceManifest['clips'] = {}
  for (const action of CREATOR_ACTIONS) {
    const available = Object.values(clips[action] ?? {}).some(
      (clip) => 'base' in clip && clip.base.length > 0,
    )
    const source = available ? clips[action] : action === 'walk' ? completed.idle : undefined
    if (!source) continue
    const directions = { ...source }
    if (!directions.left && directions.right && 'base' in directions.right)
      directions.left = { mirrorOf: 'right' }
    if (!directions.right && directions.left && 'base' in directions.left)
      directions.right = { mirrorOf: 'left' }
    const first = CREATOR_FACINGS.map((facing) => directions[facing]).find(
      (clip) => clip && 'base' in clip,
    )
    if (!first) continue
    for (const facing of CREATOR_FACINGS) directions[facing] ??= first
    completed[action] = directions
  }
  return completed
}

export { actionLabels, directionLabels, completeAppearanceDirections }
