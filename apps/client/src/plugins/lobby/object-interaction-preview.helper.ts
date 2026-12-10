import type { ObjectPreset } from '@/shared/lobby/object-interaction.dto.ts'

type PreviewActor = 'creator' | 'teammate'
type PreviewCommand =
  | { kind: 'claim'; actor: PreviewActor }
  | { kind: 'reach'; actor: PreviewActor }
  | { kind: 'advance'; actor: PreviewActor }
  | { kind: 'release'; actor: PreviewActor }
  | { kind: 'disconnect'; actor: PreviewActor }
  | { kind: 'join' }

interface InteractionPreviewState {
  occupant: PreviewActor | null
  phaseId: string | null
  observedPhaseId: string | null
  message: string
}

const initialInteractionPreview = (): InteractionPreviewState => ({
  occupant: null,
  phaseId: null,
  observedPhaseId: null,
  message: 'The point is free.',
})

const advancePreviewPhase = (
  state: InteractionPreviewState,
  preset: ObjectPreset,
): InteractionPreviewState => {
  const index = preset.phases.findIndex((phase) => phase.phaseId === state.phaseId)
  const next = preset.phases[index + 1]
  if (!next || next.kind === 'exit') return initialInteractionPreview()
  return {
    ...state,
    phaseId: next.phaseId,
    message: `${state.occupant === 'creator' ? 'Creator' : 'Teammate'}: ${next.phaseId}.`,
  }
}

const stepInteractionPreview = (
  state: InteractionPreviewState,
  preset: ObjectPreset,
  command: PreviewCommand,
): InteractionPreviewState => {
  if (command.kind === 'join')
    return {
      ...state,
      observedPhaseId: state.phaseId,
      message: state.phaseId ? `Late join sees ${state.phaseId}.` : 'Late join sees a free point.',
    }
  if (command.kind === 'claim')
    return state.occupant
      ? { ...state, message: `${command.actor} was denied: already in use.` }
      : {
          occupant: command.actor,
          phaseId: preset.phases[0]?.phaseId ?? null,
          observedPhaseId: null,
          message: `${command.actor} claimed the point.`,
        }
  if (state.occupant !== command.actor)
    return { ...state, message: `${command.actor} cannot change another player's lease.` }
  if (command.kind === 'release' || command.kind === 'disconnect')
    return { ...initialInteractionPreview(), message: `${command.actor} released the point.` }
  const phase = preset.phases.find((item) => item.phaseId === state.phaseId)
  if (command.kind === 'reach' && phase?.kind !== 'reach')
    return { ...state, message: 'The actor has already arrived.' }
  if (command.kind === 'advance' && phase?.kind !== 'timed')
    return { ...state, message: 'This phase waits for a user action.' }
  return advancePreviewPhase(state, preset)
}

export { initialInteractionPreview, stepInteractionPreview }
export type { InteractionPreviewState, PreviewActor, PreviewCommand }
