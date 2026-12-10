import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import type { GameRuntimeContext } from '@/kernel/sdk.ts'
import { resolveAsset } from '@/shared/assets/asset-library.helper.ts'
import { BaseStateSchema, type BaseAction, type BaseState } from './base.dto.ts'
import { changeBase, createBase } from './base.reducer.ts'

const useBase = (runtime: GameRuntimeContext) => {
  const ownerId = runtime.location.playerId ?? runtime.me.uid
  const own = ownerId === runtime.me.uid
  const { openRoom, assets: gameAssets } = runtime
  const room = useMemo(() => openRoom<BaseState>(ownerId), [openRoom, ownerId])
  const assets = useMemo(() => gameAssets.open(ownerId), [gameAssets, ownerId])
  const assetState = useSyncExternalStore(assets.subscribe, assets.get)
  const teammates = useSyncExternalStore(runtime.teammates.subscribe, runtime.teammates.get)
  const [base, setBase] = useState<BaseState | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [panel, setPanel] = useState<'shop' | 'workshop' | 'friends' | null>(null)
  const [uploadKind, setUploadKind] = useState<'furniture' | 'background'>('furniture')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(
    () =>
      room.subscribe(
        (value) => {
          if (value) {
            const result = BaseStateSchema.safeParse(value)
            if (result.success) setBase(result.data)
            else setError('This base cannot be loaded. Please update Gather.')
          } else if (own) {
            void room
              .transact((current) => current ?? createBase(ownerId))
              .catch((error: Error) => setError(error.message))
          } else setError('This teammate has not opened their base yet.')
        },
        (error) => setError(error.message),
      ),
    [room, own, ownerId],
  )
  const act = async (action: BaseAction) => {
    if (!own || busy) return
    setBusy(true)
    setError('')
    try {
      await room.transact((current, turn) => {
        if (!current) throw new Error('Open your base again to initialize it.')
        return changeBase(current, action, turn.player.uid, turn.now)
      })
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }
  const selection = selected ? base?.items[selected] : undefined
  const move = (x: number, y: number, rotation = selection?.rotation ?? 0) => {
    if (selected && selection) void act({ type: 'move', itemId: selected, x, y, rotation })
  }
  const background = resolveAsset(assetState.library, base?.backgroundAssetId ?? undefined)
  const owner = teammates.find((member) => member.uid === ownerId)?.displayName ?? 'Teammate'
  return {
    runtime,
    ownerId,
    own,
    assets,
    assetState,
    teammates,
    base,
    selected,
    setSelected,
    panel,
    setPanel,
    uploadKind,
    setUploadKind,
    busy,
    error,
    act,
    selection,
    move,
    background,
    owner,
  }
}
type BaseModel = ReturnType<typeof useBase>
export { useBase }
export type { BaseModel }
