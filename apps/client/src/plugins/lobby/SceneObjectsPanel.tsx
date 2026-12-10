import { useState, useSyncExternalStore, type FormEvent } from 'react'
import { AssetLibraryService, SERVER_TIME, type KernelContext } from '@/kernel/sdk.ts'
import { AssetLibraryPanel } from '@/shared/components/AssetLibraryPanel.tsx'
import { resolveAsset } from '@/shared/assets/asset-library.helper.ts'
import { SCENE_TEMPLATES, type SceneObjectDoc } from '@/shared/data/scene-object.dto.ts'
import type { LobbyService } from './lobby.service.ts'
import { objectId } from './scene-objects.helper.ts'
import { validateObjectPlacement, validateObjectLimit } from './scene-placement.helper.ts'
import { ObjectPresetPicker } from './ObjectPresetPicker.tsx'

type ObjectPosition = { x: number; y: number; w: number; h: number }
const field = 'rounded-lg bg-white/10 px-3 py-2'

const SceneObjectPlacementFields = ({
  template,
  position,
  world,
  onTemplateChange,
  onPositionChange,
}: {
  template: SceneObjectDoc['template']
  position: ObjectPosition
  world: LobbyService['world']
  onTemplateChange(template: SceneObjectDoc['template']): void
  onPositionChange(position: ObjectPosition): void
}) => (
  <>
    <label className="flex flex-col gap-1">
      Object type
      <select
        className={field}
        value={template}
        onChange={(event) => onTemplateChange(event.target.value as SceneObjectDoc['template'])}
      >
        {SCENE_TEMPLATES.map((item) => (
          <option key={item}>{item}</option>
        ))}
      </select>
    </label>
    <div className="grid grid-cols-2 gap-2">
      {(['x', 'y', 'w', 'h'] as const).map((key) => (
        <label key={key} className="flex flex-col gap-1">
          {{ x: 'Column', y: 'Row', w: 'Width', h: 'Height' }[key]}
          <input
            className={field}
            type="number"
            required
            min={key === 'w' || key === 'h' ? 1 : 0}
            max={key === 'w' || key === 'h' ? 4 : key === 'x' ? world.width - 1 : world.height - 1}
            value={position[key]}
            onChange={(event) =>
              onPositionChange({ ...position, [key]: event.target.valueAsNumber })
            }
          />
        </label>
      ))}
    </div>
  </>
)

const SavedSceneObjects = ({
  lobby,
  busy,
  onDisable,
}: {
  lobby: LobbyService
  busy: boolean
  onDisable(id: string): void
}) => (
  <div className="mt-4 flex flex-col gap-2">
    {lobby.objects
      .filter(({ data }) => data.enabled)
      .map(({ id, data }) => (
        <div key={id} className="flex justify-between gap-2 text-sm">
          <span>{data.name}</span>
          <button disabled={busy} onClick={() => onDisable(id)}>
            {data.targetId ? 'Restore original' : 'Remove'}
          </button>
        </div>
      ))}
  </div>
)

const SceneObjectDetailsFields = ({
  world,
  target,
  name,
  onTargetChange,
  onNameChange,
}: {
  world: LobbyService['world']
  target: string
  name: string
  onTargetChange(value: string): void
  onNameChange(value: string): void
}) => (
  <>
    <label className="flex flex-col gap-1">
      Object
      <select
        className={field}
        value={target}
        onChange={(event) => onTargetChange(event.target.value)}
      >
        <option value="">Add a new object</option>
        {world.objects
          .filter((object) => !object.id?.startsWith('custom-'))
          .map((object, index) => (
            <option key={objectId(object, index)} value={objectId(object, index)}>
              {object.interaction?.label ?? object.asset} ({object.x}, {object.y})
            </option>
          ))}
      </select>
    </label>
    <label className="flex flex-col gap-1">
      Name
      <input
        className={field}
        value={name}
        onChange={(event) => onNameChange(event.target.value)}
        maxLength={80}
        required
      />
    </label>
  </>
)

const SceneObjectsPanel = ({ ctx, lobby }: { ctx: KernelContext; lobby: LobbyService }) => {
  const session = useSyncExternalStore(ctx.session.subscribe, ctx.session.get)
  return session ? (
    <SceneObjectsEditor key={session.me.uid} ctx={ctx} lobby={lobby} session={session} />
  ) : null
}

const SceneObjectsEditor = ({
  ctx,
  lobby,
  session,
}: {
  ctx: KernelContext
  lobby: LobbyService
  session: NonNullable<ReturnType<KernelContext['session']['get']>>
}) => {
  useSyncExternalStore(lobby.subscribe, lobby.get)
  const [assets] = useState(() => new AssetLibraryService(session.data, session.me.uid))
  const assetState = useSyncExternalStore(assets.subscribe, assets.get)
  const [target, setTarget] = useState('')
  const [name, setName] = useState('')
  const [assetId, setAssetId] = useState('')
  const imageUrl = resolveAsset(assetState.library, assetId)?.imageUrl
  const [template, setTemplate] = useState<SceneObjectDoc['template']>('decoration')
  const [position, setPosition] = useState({ x: 3, y: 8, w: 1, h: 1 })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (!session || !imageUrl || !name.trim()) return
    setBusy(true)
    setError('')
    setSaved(false)
    try {
      validateObjectLimit(lobby.objects, target)
      if (!target) validateObjectPlacement(lobby.world, position)
      const skinId = ctx.host.getState().skinId
      await session.data.set(
        {
          collection: 'sceneObjects',
          id: target ? `${skinId}--${target}` : `${skinId}--${session.me.uid}--${assetId}`,
        },
        {
          skinId,
          targetId: target || null,
          name: name.trim(),
          assetId,
          assetOwnerId: session.me.uid,
          ...position,
          template,
          enabled: true,
          updatedBy: session.me.uid,
          updatedAt: SERVER_TIME,
        },
      )
      setSaved(true)
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }
  const disable = async (id: string) => {
    setBusy(true)
    setError('')
    try {
      await session.data.merge(
        { collection: 'sceneObjects', id },
        { enabled: false, updatedBy: session.me.uid, updatedAt: SERVER_TIME },
      )
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="h-full overflow-y-auto bg-(--surface) p-4 text-(--text)">
      <h2 className="mb-3 font-semibold">Scene artwork</h2>
      <form onSubmit={save} className="flex flex-col gap-3">
        <SceneObjectDetailsFields
          world={lobby.world}
          target={target}
          name={name}
          onTargetChange={setTarget}
          onNameChange={setName}
        />
        <AssetLibraryPanel
          library={assetState.library}
          loading={assetState.loading || busy}
          kind="furniture"
          onUpload={(file, kind) => assets.upload(file, kind)}
          onRemove={(id, assetId) => assets.remove(id, assetId)}
          onSelect={(id) => {
            setAssetId(id)
            setSaved(false)
          }}
        />
        {assetState.error && <p role="alert">{assetState.error}</p>}
        {imageUrl && (
          <img
            src={imageUrl}
            alt="Scene object preview"
            className="h-24 w-24 object-contain self-center"
          />
        )}
        {!target && (
          <SceneObjectPlacementFields
            template={template}
            position={position}
            world={lobby.world}
            onTemplateChange={setTemplate}
            onPositionChange={setPosition}
          />
        )}
        <p className="text-xs opacity-60">
          Shared with your team in this office skin. Replacing artwork keeps its existing
          interaction.
        </p>
        {error && (
          <p role="alert" className="text-rose-300">
            {error}
          </p>
        )}
        {saved && <p role="status">Scene artwork saved.</p>}
        <button
          className="rounded-lg bg-sky-400 p-2 text-slate-950 disabled:opacity-50"
          disabled={busy || !imageUrl || !session}
        >
          {busy ? 'Saving…' : 'Save object'}
        </button>
      </form>
      <SavedSceneObjects lobby={lobby} busy={busy} onDisable={(id) => void disable(id)} />
      {import.meta.env.DEV && <ObjectPresetPicker ctx={ctx} lobby={lobby} session={session} />}
    </section>
  )
}

export { SceneObjectsPanel }
