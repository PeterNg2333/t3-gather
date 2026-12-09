import type { PointerEvent } from 'react'
import type { BindingGeometry } from '@/shared/lobby/object-interaction.dto.ts'

type GeometryPoint = 'approach' | 'pose'

const pointerPosition = (event: PointerEvent<SVGCircleElement>) => {
  const rect = event.currentTarget.ownerSVGElement?.getBoundingClientRect()
  if (!rect) return null
  return {
    x: ((event.clientX - rect.left) / rect.width) * 180,
    y: ((event.clientY - rect.top) / rect.height) * 180,
  }
}

const movePoint = (
  event: PointerEvent<SVGCircleElement>,
  point: GeometryPoint,
  geometry: BindingGeometry,
  onGeometryChange: (next: BindingGeometry) => void,
): void => {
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

const dragPoint = (
  point: GeometryPoint,
  geometry: BindingGeometry,
  onGeometryChange: (next: BindingGeometry) => void,
) => ({
  onPointerDown: (event: PointerEvent<SVGCircleElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId)
    movePoint(event, point, geometry, onGeometryChange)
  },
  onPointerMove: (event: PointerEvent<SVGCircleElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      movePoint(event, point, geometry, onGeometryChange)
  },
  onPointerUp: (event: PointerEvent<SVGCircleElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId)
  },
})

const ObjectInteractionGeometry = ({
  geometry,
  artworkUrl,
  occupant,
  phaseId,
  firstPhaseId,
  onGeometryChange,
}: {
  geometry: BindingGeometry
  artworkUrl?: string
  occupant: 'creator' | 'teammate' | null
  phaseId: string | null
  firstPhaseId: string | undefined
  onGeometryChange(geometry: BindingGeometry): void
}) => (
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
    {occupant && phaseId !== firstPhaseId && (
      <rect
        x={60 + geometry.posePoint.x * 60 - 7}
        y={60 + geometry.posePoint.y * 60 - 24}
        width="14"
        height="24"
        rx="6"
        fill={occupant === 'creator' ? '#38bdf8' : '#a78bfa'}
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
      {...dragPoint('approach', geometry, onGeometryChange)}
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
      {...dragPoint('pose', geometry, onGeometryChange)}
    >
      <title>Drag pose point</title>
    </circle>
  </svg>
)

export { ObjectInteractionGeometry }
