import type {
  AnimalAnimation,
  AnimalMotion,
} from '@/plugins/games/qq-farm/scene/animal-animation.helper.ts'
import { ANIMAL_GROUNDING } from '@/plugins/games/qq-farm/scene/animal-sprites.catalog.ts'

interface AnimalPoseTarget {
  style: Pick<CSSStyleDeclaration, 'translate' | 'zIndex' | 'setProperty'>
  dataset: DOMStringMap
}

const resolveAnimationState = (
  stopped: boolean,
  resting: boolean,
  pose: AnimalAnimation,
): string => {
  if (stopped) return 'paused'
  if (resting) return 'resting'
  return pose.state
}

const paintAnimalPose = (
  target: AnimalPoseTarget,
  motion: AnimalMotion,
  pose: AnimalAnimation,
  state: string,
  previous?: AnimalAnimation,
): AnimalAnimation => {
  if (previous?.x !== pose.x || previous.y !== pose.y) {
    target.style.translate = `${pose.x.toFixed(2)}px ${pose.y.toFixed(2)}px`
  }
  const depth = String(Math.round(motion.anchorY + pose.y))
  if (target.style.zIndex !== depth) {
    target.style.zIndex = depth
  }
  if (previous?.facing !== pose.facing) {
    target.style.setProperty('--animal-facing', String(pose.facing))
  }
  if (previous?.frame !== pose.frame) {
    target.style.setProperty('--animal-frame', String(pose.frame))
    target.dataset.frame = String(pose.frame)
  }
  if (previous?.actionPose !== pose.actionPose) {
    const foot = ANIMAL_GROUNDING[motion.species].actionFeet[pose.actionPose] ?? 0
    target.style.setProperty('--animal-action-pose', String(pose.actionPose))
    target.style.setProperty('--animal-action-foot', `${(foot * 100).toFixed(1)}%`)
  }
  if (previous?.tilt !== pose.tilt) {
    target.style.setProperty('--animal-tilt', `${pose.tilt.toFixed(2)}deg`)
  }
  if (previous?.lift !== pose.lift) {
    target.style.setProperty('--animal-lift', `${pose.lift.toFixed(2)}px`)
  }
  if (previous?.sheet !== pose.sheet) {
    target.dataset.animationSheet = pose.sheet
  }
  if (target.dataset.animationState !== state) {
    target.dataset.animationState = state
  }
  return pose
}

export { paintAnimalPose, resolveAnimationState }
export type { AnimalPoseTarget }
