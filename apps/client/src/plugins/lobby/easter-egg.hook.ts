import { useState } from 'react'
import { browserStorage } from '@/plugins/lobby/cache/browser-storage.helper.ts'
import { STRIPE_EASTER_EGG } from './easter-egg.catalog.ts'

const useEasterEgg = () => {
  const [enabled, setEnabled] = useState(
    () => browserStorage.getItem(STRIPE_EASTER_EGG.storageKey) !== 'false',
  )
  const [temporary, setTemporary] = useState(false)
  const changeEnabled = (value: boolean) => {
    setEnabled(value)
    browserStorage.setItem(STRIPE_EASTER_EGG.storageKey, String(value))
    setTemporary(browserStorage.getItem(STRIPE_EASTER_EGG.storageKey) !== String(value))
  }
  return { enabled, temporary, changeEnabled }
}

export { useEasterEgg }
