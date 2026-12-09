import { useState, type PointerEvent } from 'react'
import { Eye, FastForward, LogOut, MapPin, Play, UserPlus, X } from 'lucide-react'
import type { BindingGeometry, ObjectPreset } from '@/shared/lobby/object-interaction.dto.ts'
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
  const pointerPosition = (event: PointerEvent<SVGCircleElement>) => {
    const rect = event.currentTarget.ownerSVGElement?.getBoundingClientRect()
    if (!rect) return null
    return {
      x: ((event.clientX - rect.left) / rect.width) * 180,
      y: ((event.clientY - rect.top) / rect.height) * 180,
    }
  }
  const movePoint = (event: PointerEvent<SVGCircleElement>, point: 'approach' | 'pose') => {
    const position = pointerPosition(event)
    if (!position) return
    if (point === 'approach') {
      const x = Math.max(-1, Math.min(1, Math.round((position.x - 90) / 60)))
      const y = Math.max(-1, Math.min(1, Math.round((position.y - 90) / 60)))
      if (x !== geometry.approachTile.x || y !== geometry.approachTile.y)
        onGeometryChange({ ...geometry, approachTile: { x, y } })
      return
    }
    const x = Math.round(Math.max(0, Math.min(1, (position.x - 60) / 60)) * 20) / 20
    const y = Math.round(Math.max(0, Math.min(1, (position.y - 60) / 60)) * 20) / 20
    if (x !== geometry.posePoint.x || y !== geometry.posePoint.y)
      onGeometryChange({ ...geometry, posePoint: { x, y } })
  }
  const dragPoint = (point: 'approach' | 'pose') => ({
    onPointerDown: (event: PointerEvent<SVGCircleElement>) => {
      event.currentTarget.setPointerCapture(event.pointerId)
      movePoint(event, point)
    },
    onPointerMove: (event: PointerEvent<SVGCircleElement>) => {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) movePoint(event, point)
    },
    onPointerUp: (event: PointerEvent<SVGCircleElement>) => {
      if (event.currentTarget.hasPointerCapture(event.pointerId))
        event.currentTarget.releasePointerCapture(event.pointerId)
    },
  })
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
        <svg
          viewBox="0 0 180 180"
          role="img"
          aria-label="Interaction geometry preview"
          className="size-36 touch-none rounded bg-black/20"
        >
          <rect x="60" y="60" width="60" height="60" fill="#475569" stroke="#94a3b8" />
          {artworkUrl && (
            <image
              href={artworkUrl}
              x="60"
              y="60"
              width="60"
              height="60"
              preserveAspectRatio="xMidYMid meet"
            />
          )}
          <rect
            x={60 + geometry.hitArea.x * 60}
            y={60 + geometry.hitArea.y * 60}
            width={geometry.hitArea.w * 60}
            height={geometry.hitArea.h * 60}
            fill="none"
            stroke="#4ade80"
            strokeWidth="2"
          />
          {geometry.collisionArea.w > 0 && geometry.collisionArea.h > 0 && (
            <rect
              x={60 + geometry.collisionArea.x * 60}
              y={60 + geometry.collisionArea.y * 60}
              width={geometry.collisionArea.w * 60}
              height={geometry.collisionArea.h * 60}
              fill="#fb7185"
              fillOpacity="0.55"
            />
          )}
          {state.occupant && state.phaseId !== preset.phases[0]?.phaseId && (
            <rect
              x={60 + geometry.posePoint.x * 60 - 7}
              y={60 + geometry.posePoint.y * 60 - 24}
              width="14"
              height="24"
              rx="6"
              fill={state.occupant === 'creator' ? '#38bdf8' : '#a78bfa'}
              stroke="#f8fafc"
            />
          )}
          <circle
            cx={90 + geometry.approachTile.x * 60}
            cy={90 + geometry.approachTile.y * 60}
            r="10"
            fill="#38bdf8"
            fillOpacity="0.7"
            className="cursor-grab"
            {...dragPoint('approach')}
          >
            <title>Drag approach tile</title>
          </circle>
          <circle
            cx={60 + geometry.posePoint.x * 60}
            cy={60 + geometry.posePoint.y * 60}
            r="9"
            fill="#fde047"
            fillOpacity="0.8"
            className="cursor-grab"
            {...dragPoint('pose')}
          >
            <title>Drag pose point</title>
          </circle>
        </svg>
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
