import type { LobbyObject } from '@/shared/lobby/layout.dto.ts'
import { LobbyStatueSchema, type LobbyStatue } from '@/shared/lobby/statue.dto.ts'

const STATUE_COLUMNS = [12, 18, 3, 25, 6, 22, 9, 27] as const

const statueObjects = (statues: readonly LobbyStatue[]): LobbyObject[] => {
  if (statues.length > STATUE_COLUMNS.length)
    throw new Error(`The lobby supports up to ${STATUE_COLUMNS.length} statues.`)
  return statues.map((entry, index) => {
    const parsed = LobbyStatueSchema.safeParse(entry)
    if (!parsed.success) throw new Error(`Invalid public statue at position ${index + 1}.`)
    const { displayName, role, avatar } = parsed.data
    return {
      id: `honor-statue-${index}`,
      asset: 'honor-statue',
      x: STATUE_COLUMNS[index],
      y: 15,
      w: 2,
      h: 1,
      solid: true,
      statue: { displayName: displayName.trim(), role, avatar },
    }
  })
}

export { statueObjects }
