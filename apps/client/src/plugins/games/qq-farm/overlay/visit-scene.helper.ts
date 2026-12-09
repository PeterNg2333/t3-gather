import type { FarmPanel } from '../channel.types.ts'

const visitSceneKey = (uid: string, roomId: string) =>
  `qq-farm.visit-scene:${JSON.stringify([uid, roomId])}`

const rememberVisitScene = (
  uid: string,
  roomId: string,
  ownerId: string,
  scene: FarmPanel,
): void => {
  try {
    const key = visitSceneKey(uid, roomId)
    if (scene === 'pasture' || scene === 'workshop')
      globalThis.sessionStorage?.setItem(key, JSON.stringify({ ownerId, scene }))
    else globalThis.sessionStorage?.removeItem(key)
  } catch {
    return
  }
}

const readVisitScene = (uid: string, roomId: string, ownerId: string): FarmPanel => {
  try {
    const key = visitSceneKey(uid, roomId)
    const saved = globalThis.sessionStorage?.getItem(key)
    if (!saved) return null
    const value: unknown = JSON.parse(saved)
    if (
      typeof value === 'object' &&
      value !== null &&
      'ownerId' in value &&
      value.ownerId === ownerId &&
      'scene' in value &&
      (value.scene === 'pasture' || value.scene === 'workshop')
    )
      return value.scene
  } catch {
    return null
  }
  return null
}

export { rememberVisitScene, readVisitScene }
