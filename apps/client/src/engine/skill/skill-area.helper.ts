import type { SkillShape } from '@/shared/lobby/skill/skill.types.ts'

interface SkillPoint {
  x: number
  y: number
}

interface SkillArea {
  shape: SkillShape
  rangeTiles: number
  radiusTiles: number
}

type WalkableCheck = (x: number, y: number) => boolean

const SKILL_AREA = {
  bodyRadiusTiles: 0.45,
  lineHalfWidthTiles: 0.5,
  coneHalfAngleDeg: 30,
  stepTiles: 0.25,
} as const

const direction = (angleDeg: number): SkillPoint => {
  const radians = (angleDeg * Math.PI) / 180
  return { x: Math.cos(radians), y: Math.sin(radians) }
}

const clipRange = (
  origin: SkillPoint,
  angleDeg: number,
  rangeTiles: number,
  walkable?: WalkableCheck,
): number => {
  if (!walkable || rangeTiles <= 0) return Math.max(0, rangeTiles)
  const heading = direction(angleDeg)
  let reached = 0
  for (
    let distance = SKILL_AREA.stepTiles;
    distance <= rangeTiles;
    distance += SKILL_AREA.stepTiles
  ) {
    const x = Math.round(origin.x + heading.x * distance)
    const y = Math.round(origin.y + heading.y * distance)
    if (!walkable(x, y)) return reached
    reached = distance
  }
  return rangeTiles
}

const inSkillArea = (
  area: SkillArea,
  origin: SkillPoint,
  angleDeg: number,
  point: SkillPoint,
  walkable?: WalkableCheck,
): boolean => {
  if (area.shape === 'self') return false
  const heading = direction(angleDeg)
  const dx = point.x - origin.x
  const dy = point.y - origin.y
  const reach = clipRange(origin, angleDeg, area.rangeTiles, walkable)
  if (area.shape === 'circle') {
    const center = { x: origin.x + heading.x * reach, y: origin.y + heading.y * reach }
    const distance = Math.hypot(point.x - center.x, point.y - center.y)
    return distance <= area.radiusTiles + SKILL_AREA.bodyRadiusTiles
  }
  const along = dx * heading.x + dy * heading.y
  const across = Math.abs(-dx * heading.y + dy * heading.x)
  if (area.shape === 'single') {
    return (
      along >= 0 &&
      along <= reach + SKILL_AREA.bodyRadiusTiles &&
      across <= SKILL_AREA.bodyRadiusTiles
    )
  }
  if (area.shape === 'line') {
    return (
      along >= 0 &&
      along <= reach + SKILL_AREA.bodyRadiusTiles &&
      across <= SKILL_AREA.lineHalfWidthTiles + SKILL_AREA.bodyRadiusTiles
    )
  }
  const distance = Math.hypot(dx, dy)
  if (distance === 0) return true
  if (distance > reach + SKILL_AREA.bodyRadiusTiles) return false
  const spread = (Math.acos(Math.min(1, Math.max(-1, along / distance))) * 180) / Math.PI
  return spread <= SKILL_AREA.coneHalfAngleDeg
}

export { clipRange, inSkillArea, SKILL_AREA }
export type { SkillArea, SkillPoint, WalkableCheck }
