import { Check, ImagePlus, UserRoundCheck } from 'lucide-react'
import type { GridSettings } from './sprite-sheet.helper.ts'
import type { AssignedFrame, CreatorAction, CreatorFacing } from './creator-draft.helper.ts'

type Step = 'import' | 'slice' | 'assign' | 'timeline' | 'scene' | 'review'
type Confirmation =
  | { kind: 'grid'; sourceId: string; grid: GridSettings; affected: string[] }
  | { kind: 'source'; sourceId: string; affected: string[] }
  | { kind: 'mirror'; action: CreatorAction; facing: 'left' | 'right'; target: 'left' | 'right' }
  | {
      kind: 'eight'
      action: CreatorAction
      facing: CreatorFacing
      sourceId: string
      start: number
      order: 'interleaved' | 'base-first'
    }
  | { kind: 'resume' | 'delete' | 'close' }

const steps: { id: Step; label: string; icon: typeof ImagePlus }[] = [
  { id: 'import', label: 'Images', icon: ImagePlus },
  { id: 'assign', label: 'Actions', icon: Check },
  { id: 'review', label: 'Preview and use', icon: UserRoundCheck },
]

const EMPTY_FRAMES: AssignedFrame[] = []
const primaryStep = {
  import: 'import',
  slice: 'import',
  assign: 'assign',
  timeline: 'assign',
  scene: 'review',
  review: 'review',
} as const

export { steps, primaryStep, EMPTY_FRAMES }
export type { Step, Confirmation }
