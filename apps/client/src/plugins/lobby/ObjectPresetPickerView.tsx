import type { BindingGeometry, ObjectPreset } from '@/shared/lobby/object-interaction.dto.ts'
import type { LobbyService } from './lobby.service.ts'
import { ObjectPresetGeometryFields } from './ObjectPresetGeometryFields.tsx'

type PickerObject = LobbyService['world']['objects'][number]

const ObjectPresetPickerView = ({
  objects,
  object,
  objectId,
  presetId,
  geometry,
  preset,
  problems,
  error,
  saved,
  busy,
  onObjectChange,
  onPresetChange,
  onGeometryChange,
  onSave,
}: {
  objects: readonly PickerObject[]
  object: PickerObject | undefined
  objectId: string
  presetId: string
  geometry: BindingGeometry | null
  preset: ObjectPreset | null
  problems: readonly string[]
  error: string
  saved: boolean
  busy: boolean
  onObjectChange(id: string): void
  onPresetChange(id: string): void
  onGeometryChange(geometry: BindingGeometry): void
  onSave(): void
}) => (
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
        onChange={(event) => onObjectChange(event.target.value)}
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
            onChange={(event) => onPresetChange(event.target.value)}
          >
            <option value="">Use existing interaction</option>
            <option value="seat">Sit</option>
            <option value="computer">Sit and type</option>
          </select>
        </label>
        {geometry && preset && (
          <ObjectPresetGeometryFields
            key={`${object.id}/${presetId}`}
            geometry={geometry}
            preset={preset}
            artworkUrl={object.imageUrl}
            onGeometryChange={onGeometryChange}
          />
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
          onClick={onSave}
          className="rounded-lg bg-sky-400 px-3 py-2 text-sm text-slate-950 disabled:opacity-40"
        >
          {busy ? 'Saving…' : 'Save interaction'}
        </button>
      </>
    )}
  </section>
)

export { ObjectPresetPickerView }
