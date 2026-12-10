import { useState, useSyncExternalStore } from 'react'
import type { KernelContext, SessionPort } from '@/kernel/sdk.ts'
import type { BindingGeometry, ObjectPresetBinding } from '@/shared/lobby/object-interaction.dto.ts'
import { bindingGeometry, registeredPreset } from '@/shared/lobby/object-presets.catalog.ts'
import type { LobbyService } from './lobby.service.ts'
import { ObjectPresetPickerView } from './ObjectPresetPickerView.tsx'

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
  const changeObject = (id: string) => {
    setObjectId(id)
    setSelection(null)
    setSaved(false)
  }
  const changePreset = (nextPreset: string) => {
    const nextBinding: ObjectPresetBinding | null =
      object?.id && nextPreset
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
  }
  return (
    <ObjectPresetPickerView
      objects={objects}
      object={object}
      objectId={objectId}
      presetId={presetId}
      geometry={geometry}
      preset={preset}
      problems={problems}
      error={error}
      saved={saved}
      busy={busy}
      onObjectChange={changeObject}
      onPresetChange={changePreset}
      onGeometryChange={changeGeometry}
      onSave={() => void save()}
    />
  )
}

export { ObjectPresetPicker }
