import { useState, useSyncExternalStore } from 'react'
import type { KernelContext, SessionPort } from '@/kernel/sdk.ts'
import type { BindingGeometry, ObjectPresetBinding } from '@/shared/lobby/object-interaction.dto.ts'
import { bindingGeometry, registeredPreset } from '@/shared/lobby/object-presets.catalog.ts'
import type { LobbyService } from './lobby.service.ts'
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

const ObjectPresetPicker = ({
  ctx,
  lobby,
  session,
}: {
  ctx: KernelContext
  lobby: LobbyService
  session: SessionPort
}) => {
  useSyncExternalStore(lobby.subscribe, () => lobby.get().bindingsRevision)
  const objects = lobby.world.objects.filter(
    (object) =>
      object.id &&
      object.w === 1 &&
      object.h === 1 &&
      (object.asset === 'chair' || object.asset === 'seat' || object.asset === 'computer'),
  )
  const [objectId, setObjectId] = useState('')
  const [selection, setSelection] = useState<{
    objectId: string
    presetId: string
    geometry: BindingGeometry | null
  } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const object = objects.find((item) => item.id === objectId)
  const skinId = ctx.host.getState().skinId
  const presetId =
    selection?.objectId === objectId
      ? selection.presetId
      : (lobby.getPresetBinding(objectId)?.presetId ?? '')
  const baseBinding: ObjectPresetBinding | null =
    object?.id && presetId
      ? {
          skinId,
          objectId: object.id,
          presetId,
          versionId: 'v1',
          expectedTemplate: object.asset === 'computer' ? 'computer' : 'seat',
          footprint: { w: 1, h: 1 },
        }
      : null
  const geometry =
    selection?.objectId === objectId
      ? selection.geometry
      : (lobby.getPresetBinding(objectId)?.geometry ??
        (baseBinding ? bindingGeometry(baseBinding) : null))
  const binding: ObjectPresetBinding | null =
    baseBinding && geometry ? { ...baseBinding, geometry } : null
  const preset = binding ? registeredPreset(binding) : null
  const problems = binding ? lobby.validateBindingDraft(binding) : []
  const changeGeometry = (next: BindingGeometry) => {
    setSelection({ objectId, presetId, geometry: next })
    setSaved(false)
  }
  const save = async () => {
    if (!object?.id) return
    setBusy(true)
    setError('')
    setSaved(false)
    const ref = { collection: 'objectPresetBindings' as const, id: `${skinId}--${object.id}` }
    try {
      if (!presetId) await session.data.remove(ref)
      else {
        if (!binding || problems.length) throw new Error(problems[0] ?? 'Invalid geometry.')
        await session.data.set(ref, binding)
      }
      setSaved(true)
      setSelection(null)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save this interaction.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <section
      aria-label="Object interactions"
      className="mt-5 space-y-3 border-t border-white/15 pt-4"
    >
      <h3 className="text-sm font-semibold">Object interactions</h3>
      <label className="block text-xs">
        Interaction object
        <select
          className="mt-1 w-full rounded-lg bg-white/10 px-3 py-2"
          value={objectId}
          onChange={(event) => {
            setObjectId(event.target.value)
            setSelection(null)
            setSaved(false)
          }}
        >
          <option value="">Select an object</option>
          {objects.map((item) => (
            <option key={item.id} value={item.id}>
              {item.interaction?.label ?? item.asset} · {item.id}
            </option>
          ))}
        </select>
      </label>
      {object && (
        <>
          <label className="block text-xs">
            Preset
            <select
              className="mt-1 w-full rounded-lg bg-white/10 px-3 py-2"
              value={presetId}
              onChange={(event) => {
                const nextPreset = event.target.value
                const nextBinding: ObjectPresetBinding | null =
                  object.id && nextPreset
                    ? {
                        skinId,
                        objectId: object.id,
                        presetId: nextPreset,
                        versionId: 'v1',
                        expectedTemplate: object.asset === 'computer' ? 'computer' : 'seat',
                        footprint: { w: 1, h: 1 },
                      }
                    : null
                setSelection({
                  objectId,
                  presetId: nextPreset,
                  geometry: nextBinding ? bindingGeometry(nextBinding) : null,
                })
                setSaved(false)
              }}
            >
              <option value="">Use existing interaction</option>
              <option value="seat">Sit</option>
              <option value="computer">Sit and type</option>
            </select>
          </label>
          {geometry && preset && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <NumberField
                  label="Approach X"
                  value={geometry.approachTile.x}
                  min={-1}
                  max={1}
                  step={1}
                  onChange={(value) =>
                    changeGeometry({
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
                    changeGeometry({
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
                    changeGeometry({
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
                    changeGeometry({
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
                    changeGeometry({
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
                onChange={(area) => changeGeometry({ ...geometry, hitArea: area })}
              />
              <AreaFields
                title="Collision"
                area={geometry.collisionArea}
                onChange={(area) => changeGeometry({ ...geometry, collisionArea: area })}
              />
              <p className="text-xs opacity-70">
                Collision blocks the tile when its centre is covered. Set both dimensions to 0 for a
                passable tile.
              </p>
              <ObjectInteractionSimulator
                key={`${object.id}/${presetId}`}
                preset={preset}
                geometry={geometry}
                artworkUrl={object.imageUrl}
                onGeometryChange={changeGeometry}
              />
            </>
          )}
          {problems.length > 0 && (
            <p role="alert" className="text-xs text-rose-300">
              {problems[0]}
            </p>
          )}
          {error && (
            <p role="alert" className="text-xs text-rose-300">
              {error}
            </p>
          )}
          {saved && (
            <p role="status" className="text-xs text-emerald-300">
              Interaction saved.
            </p>
          )}
          <button
            type="button"
            disabled={busy || problems.length > 0}
            onClick={() => void save()}
            className="rounded-lg bg-sky-400 px-3 py-2 text-sm text-slate-950 disabled:opacity-40"
          >
            {busy ? 'Saving…' : 'Save interaction'}
          </button>
        </>
      )}
    </section>
  )
}

export { ObjectPresetPicker }
