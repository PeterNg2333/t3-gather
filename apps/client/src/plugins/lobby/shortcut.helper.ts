import type { ProjectileKind } from '@/kernel/sdk.ts'
import { PROJECTILE_KINDS } from '@/shared/constants.ts'

const nextProjectile = (current: ProjectileKind | null, direction: number): ProjectileKind => {
  const count = PROJECTILE_KINDS.length
  const index = current ? PROJECTILE_KINDS.indexOf(current) : direction > 0 ? -1 : 0
  return PROJECTILE_KINDS[(index + direction + count) % count]
}

const wheelDirection = (event: Pick<WheelEvent, 'ctrlKey' | 'metaKey' | 'deltaX' | 'deltaY'>) => {
  if (event.ctrlKey || event.metaKey) return 0
  const { deltaX, deltaY } = event
  return Math.sign(Math.abs(deltaX) > Math.abs(deltaY) ? deltaX : deltaY)
}

const isEditing = (target: Element | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || target.matches('input, textarea, select'))

export { isEditing, nextProjectile, wheelDirection }
