import type { SkinPlugin } from '@/kernel/sdk.ts'
import { SKIN_STORAGE } from './constants.ts'

const readSavedSkinId = (): string => {
  try {
    return window.localStorage.getItem(SKIN_STORAGE.key) ?? SKIN_STORAGE.fallbackId
  } catch {
    return SKIN_STORAGE.fallbackId
  }
}

const saveSkinId = (skinId: string): void => {
  try {
    window.localStorage.setItem(SKIN_STORAGE.key, skinId)
  } catch (error) {
    console.warn('Could not remember the chosen skin', error)
  }
}

const buildSkinCss = ({ id, tokens }: Pick<SkinPlugin, 'id' | 'tokens'>): string => {
  const declarations = Object.entries(tokens)
    .map(([token, value]) => `${token}: ${value};`)
    .join(' ')
  return `:root[data-skin="${id}"] { ${declarations} }`
}

export { buildSkinCss, readSavedSkinId, saveSkinId }
