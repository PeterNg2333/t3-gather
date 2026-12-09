import type { BindingGeometry, ObjectPreset } from '@/shared/lobby/object-interaction.dto.ts'
import { ObjectInteractionSimulator } from './ObjectInteractionSimulator.tsx'

type UnitRect = BindingGeometry['hitArea']

const NumberField = ({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  onChange(value: number): void
}) => (
  <label className="min-w-0 text-xs">
    {label}
    <input
      className="w-full rounded-lg bg-white/10 px-2 py-1 text-sm"
      type="number"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(event) => onChange(event.target.valueAsNumber)}
    />
  </label>
)

const AreaFields = ({
  title,
  area,
  onChange,
}: {
  title: string
  area: UnitRect
  onChange(area: UnitRect): void
}) => (
  <fieldset className="grid grid-cols-4 gap-1">
    <legend className="mb-1 text-xs font-medium">{title}</legend>
    {(['x', 'y', 'w', 'h'] as const).map((key) => (
      <NumberField
        key={key}
        label={`${title} ${key.toUpperCase()}`}
        value={area[key]}
        min={0}
        max={1}
        step={0.1}
        onChange={(value) => onChange({ ...area, [key]: value })}
      />
    ))}
  </fieldset>
)

const ObjectPresetGeometryFields = ({
  geometry,
  preset,
  artworkUrl,
  onGeometryChange,
}: {
  geometry: BindingGeometry
  preset: ObjectPreset
  artworkUrl?: string
  onGeometryChange(geometry: BindingGeometry): void
}) => (
  <>
    <div className="grid grid-cols-2 gap-2">
      <NumberField
        label="Approach X"
        value={geometry.approachTile.x}
        min={-1}
        max={1}
        step={1}
        onChange={(value) =>
          onGeometryChange({
            ...geometry,
            approachTile: { ...geometry.approachTile, x: value },
          })
        }
      />
      <NumberField
        label="Approach Y"
        value={geometry.approachTile.y}
        min={-1}
        max={1}
        step={1}
        onChange={(value) =>
          onGeometryChange({
            ...geometry,
            approachTile: { ...geometry.approachTile, y: value },
          })
        }
      />
      <NumberField
        label="Pose X"
        value={geometry.posePoint.x}
        min={0}
        max={1}
        step={0.1}
        onChange={(value) =>
          onGeometryChange({
            ...geometry,
            posePoint: { ...geometry.posePoint, x: value },
          })
        }
      />
      <NumberField
        label="Pose Y"
        value={geometry.posePoint.y}
        min={0}
        max={1}
        step={0.1}
        onChange={(value) =>
          onGeometryChange({
            ...geometry,
            posePoint: { ...geometry.posePoint, y: value },
          })
        }
      />
    </div>
    <label className="block text-xs">
      Facing
      <select
        className="mt-1 w-full rounded-lg bg-white/10 px-2 py-1 text-sm"
        value={geometry.facing}
        onChange={(event) =>
          onGeometryChange({
            ...geometry,
            facing: event.target.value as BindingGeometry['facing'],
          })
        }
      >
        <option value="up">Up</option>
        <option value="down">Down</option>
        <option value="left">Left</option>
        <option value="right">Right</option>
      </select>
    </label>
    <AreaFields
      title="Hit area"
      area={geometry.hitArea}
      onChange={(area) => onGeometryChange({ ...geometry, hitArea: area })}
    />
    <AreaFields
      title="Collision"
      area={geometry.collisionArea}
      onChange={(area) => onGeometryChange({ ...geometry, collisionArea: area })}
    />
    <p className="text-xs opacity-70">
      Collision blocks the tile when its centre is covered. Set both dimensions to 0 for a passable
      tile.
    </p>
    <ObjectInteractionSimulator
      preset={preset}
      geometry={geometry}
      artworkUrl={artworkUrl}
      onGeometryChange={onGeometryChange}
    />
  </>
)

export { ObjectPresetGeometryFields }
