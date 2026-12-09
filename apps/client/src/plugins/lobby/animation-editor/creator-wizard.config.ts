import { Check, Eye, ImagePlus, PackageCheck, Play, Scissors } from 'lucide-react'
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
  { id: 'import', label: 'Import', icon: ImagePlus },
  { id: 'slice', label: 'Slice', icon: Scissors },
  { id: 'assign', label: 'Assign', icon: Check },
  { id: 'timeline', label: 'Timeline', icon: Play },
  { id: 'scene', label: 'Scene', icon: Eye },
  { id: 'review', label: 'Check and export', icon: PackageCheck },
]

const EMPTY_FRAMES: AssignedFrame[] = []

export { steps, EMPTY_FRAMES }
export type { Step, Confirmation }
