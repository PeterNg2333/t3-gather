import type { Hand, HandAction, Street } from '@/plugins/games/texas-holdem/model/table.dto.ts'

type ColumnId = 'blinds' | Street

interface ActionLine {
  uid: string
  name: string
  text: string
  kind: HandAction['kind']
}

interface ActionColumn {
  id: ColumnId
  label: string
  pot: number | null
  lines: ActionLine[]
}

const COLUMNS: { id: ColumnId; label: string; boardCards: number }[] = [
  { id: 'blinds', label: 'Blinds', boardCards: 0 },
  { id: 'preflop', label: 'Pre-flop', boardCards: 0 },
  { id: 'flop', label: 'Flop', boardCards: 3 },
  { id: 'turn', label: 'Turn', boardCards: 4 },
  { id: 'river', label: 'River', boardCards: 5 },
]

const actionText = ({ kind, to }: Pick<HandAction, 'kind' | 'to'>, paid: number = to): string => {
  switch (kind) {
    case 'sb':
      return `SB ${to}`
    case 'bb':
      return `BB ${to}`
    case 'fold':
      return 'Fold'
    case 'check':
      return 'Check'
    case 'call':
      return `Call ${paid}`
    case 'bet':
      return `Bet ${to}`
    case 'raise':
      return `Raise to ${to}`
    default:
      return `All in ${to}`
  }
}

const paidAt = (actions: readonly HandAction[], index: number) =>
  actions[index].pot - (index > 0 ? actions[index - 1].pot : 0)

const columnOf = (action: HandAction): ColumnId =>
  action.kind === 'sb' || action.kind === 'bb' ? 'blinds' : action.street

const actionColumns = (
  actions: readonly HandAction[],
  nameOf: (uid: string) => string,
  boardCards: number,
): ActionColumn[] => {
  let pot: number | null = null
  return COLUMNS.map(({ id, label, boardCards: needed }) => {
    const mine = actions.flatMap((action, index) => (columnOf(action) === id ? [index] : []))
    const reached =
      mine.length > 0 || (id !== 'blinds' && actions.length > 0 && boardCards >= needed)
    pot = mine.length > 0 ? actions[mine[mine.length - 1]].pot : reached ? pot : null
    const lines = mine.map((index) => ({
      uid: actions[index].uid,
      name: nameOf(actions[index].uid),
      text: actionText(actions[index], paidAt(actions, index)),
      kind: actions[index].kind,
    }))
    return { id, label, pot, lines }
  })
}

const lastActionText = (hand: Hand | null, uid: string): ActionLine | null => {
  const actions = hand?.actions ?? []
  for (let index = actions.length - 1; index >= 0; index -= 1) {
    const action = actions[index]
    if (action.uid !== uid) continue
    if (action.street !== hand?.street && action.kind !== 'fold') return null
    const text = actionText(action, paidAt(actions, index))
    return { uid, name: '', text, kind: action.kind }
  }
  return null
}

export { actionColumns, lastActionText }
export type { ActionColumn, ActionLine }
