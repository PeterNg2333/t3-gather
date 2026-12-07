import type { ProjectileKind } from '@/shared/types.ts'

type ReactionKind = ProjectileKind | 'steam'

const resolveReaction = (
  previous: { kind: ReactionKind; until: number } | undefined,
  incoming: ProjectileKind,
  now: number,
): ReactionKind => {
  if (
    previous &&
    previous.until > now &&
    ((previous.kind === 'fire' && incoming === 'water') ||
      (previous.kind === 'water' && incoming === 'fire'))
  )
    return 'steam'
  return incoming
}

export { resolveReaction }
export type { ReactionKind }
