import type { Uid } from '@/kernel/sdk.ts'
import type { FarmPanel } from '@/plugins/games/qq-farm/channel.types.ts'
import type { CropId, FarmAction, FarmTool } from '@/plugins/games/qq-farm/model/types.ts'
import { farmText } from '@/plugins/games/qq-farm/model/locale.helper.ts'
import type { FarmRuntime } from '../farm.sync.ts'
import { useEffect } from 'react'
import { useFarmOverlayState } from './farm-overlay-state.hooks.ts'
import { rememberVisitScene } from './visit-scene.helper.ts'

const useFarmOverlay = (runtime: FarmRuntime) => {
  const state = useFarmOverlayState(runtime)
  const { snapshot, teammates, panel, setPanel, setNotice } = state
  const t = (key: Parameters<typeof farmText>[1], values?: Record<string, string | number>) =>
    farmText(snapshot.locale, key, values)
  const myFarm = snapshot.roomState?.players[runtime.me.uid]
  const viewedFarm = snapshot.roomState?.players[snapshot.ownerId]
  const own = snapshot.ownerId === runtime.me.uid
  const selectedPlot =
    panel.plotIndex === undefined ? undefined : viewedFarm?.plots[panel.plotIndex]
  const close = (): void => {
    if (panel.name === 'pasture' || panel.name === 'workshop') setNotice(null)
    setPanel({ name: null })
  }
  const open = (name: FarmPanel): void => {
    if (name === 'pasture' || name === 'workshop') {
      setNotice(null)
      selectTool(own ? 'smart' : 'steal')
    }
    setPanel({ name: name === 'log' && !own ? 'friends' : name })
  }
  const dispatch = (action: FarmAction): void => runtime.channel.emit('farm:dispatch', { action })
  const selectTool = (tool: FarmTool): void => runtime.channel.emit('farm:set-tool', { tool })
  const plant = (cropId: CropId): void => {
    runtime.channel.emit('farm:set-seed', { cropId })
    selectTool('plant')
    if (selectedPlot) {
      dispatch({ type: 'plant', plotIndex: selectedPlot.index, cropId, autoBuy: true })
    }
    close()
  }
  const visit = (uid: Uid): void => {
    if (uid === snapshot.ownerId) return
    rememberVisitScene(runtime.me.uid, runtime.location.roomId, uid, panel.name)
    if (panel.name !== 'pasture' && panel.name !== 'workshop') close()
    runtime.actions.visit(uid)
  }
  const invite = (uid: Uid): void => {
    const name = teammates.find((mate) => mate.uid === uid)?.displayName ?? ''
    void runtime.actions
      .invite(uid)
      .then(() => setNotice({ message: t('invited', { name }), tone: 'success' }))
      .catch(() => setNotice({ message: t('inviteFailed'), tone: 'error' }))
  }
  useEffect(
    () =>
      runtime.channel.on('farm:next-found', ({ ownerId }) => {
        if (!ownerId) {
          setNotice({ message: farmText(snapshot.locale, 'noActionableFriends'), tone: 'info' })
          return
        }
        if (ownerId === snapshot.ownerId) return
        rememberVisitScene(runtime.me.uid, runtime.location.roomId, ownerId, panel.name)
        if (panel.name !== 'pasture' && panel.name !== 'workshop') setPanel({ name: null })
        runtime.actions.visit(ownerId)
      }),
    [runtime, panel.name, snapshot.ownerId, snapshot.locale, setNotice, setPanel],
  )
  return {
    channel: runtime.channel,
    snapshot,
    teammates,
    panel,
    now: state.now,
    size: state.size,
    notice: state.notice,
    root: state.root,
    myFarm,
    viewedFarm,
    own,
    selectedPlot,
    close,
    open,
    dispatch,
    selectTool,
    plant,
    visit,
    invite,
  }
}

type FarmOverlayModel = ReturnType<typeof useFarmOverlay>

export { useFarmOverlay }
export type { FarmOverlayModel }
export type { Notice } from './farm-overlay-state.hooks.ts'
