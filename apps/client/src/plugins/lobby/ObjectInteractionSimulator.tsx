import { useState } from 'react'
import { Eye, FastForward, LogOut, MapPin, Play, UserPlus, X } from 'lucide-react'
import type { BindingGeometry, ObjectPreset } from '@/shared/lobby/object-interaction.dto.ts'
import { ObjectInteractionGeometry } from './ObjectInteractionGeometry.tsx'
import {
  initialInteractionPreview,
  stepInteractionPreview,
  type PreviewCommand,
} from './object-interaction-preview.helper.ts'

const ObjectInteractionSimulator = ({
  preset,
  geometry,
  artworkUrl,
  onGeometryChange,
}: {
  preset: ObjectPreset
  geometry: BindingGeometry
  artworkUrl?: string
  onGeometryChange(geometry: BindingGeometry): void
}) => {
  const [state, setState] = useState(initialInteractionPreview)
  const send = (command: PreviewCommand) =>
    setState((current) => stepInteractionPreview(current, preset, command))
  const actor = state.occupant ?? 'creator'
  const buttons: { label: string; command: PreviewCommand; icon: typeof Play }[] = [
    { label: 'Creator claims', command: { kind: 'claim', actor: 'creator' }, icon: Play },
    { label: 'Teammate claims', command: { kind: 'claim', actor: 'teammate' }, icon: UserPlus },
    { label: 'Reach point', command: { kind: 'reach', actor }, icon: MapPin },
    { label: 'Finish timed phase', command: { kind: 'advance', actor }, icon: FastForward },
    { label: 'Late join', command: { kind: 'join' }, icon: Eye },
    { label: 'Cancel', command: { kind: 'release', actor }, icon: X },
    { label: 'Disconnect', command: { kind: 'disconnect', actor }, icon: LogOut },
  ]
  return (
    <section
      className="space-y-2 rounded-lg border border-white/10 p-2"
      aria-label="Interaction simulation"
    >
      <div className="grid gap-2 sm:grid-cols-[9rem_1fr]">
        <ObjectInteractionGeometry
          geometry={geometry}
          artworkUrl={artworkUrl}
          occupant={state.occupant}
          phaseId={state.phaseId}
          firstPhaseId={preset.phases[0]?.phaseId}
          onGeometryChange={onGeometryChange}
        />
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
            <span>
              <span className="text-sky-400">●</span> Approach
            </span>
            <span>
              <span className="text-yellow-300">●</span> Pose
            </span>
            <span>
              <span className="text-green-400">□</span> Hit
            </span>
            <span>
              <span className="text-rose-400">■</span> Collision
            </span>
          </div>
          <p className="text-xs">
            {state.occupant ?? 'Free'} · {state.phaseId ?? 'idle'}
          </p>
          <p role="status" className="min-h-8 text-xs">
            {state.message}
          </p>
          {state.observedPhaseId && <p className="text-xs">Late join: {state.observedPhaseId}</p>}
        </div>
      </div>
      <div className="flex flex-wrap gap-1">
        {buttons.map(({ label, command, icon: Icon }) => (
          <button
            key={label}
            type="button"
            aria-label={label}
            title={label}
            className="rounded border border-white/15 bg-white/5 p-2 hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-sky-300"
            onClick={() => send(command)}
          >
            <Icon size={15} aria-hidden />
          </button>
        ))}
      </div>
    </section>
  )
}

export { ObjectInteractionSimulator }
