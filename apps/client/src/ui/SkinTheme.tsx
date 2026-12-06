import { useEffect } from 'react'
import { useHostState, useShell } from './shell.hooks.ts'
import { buildSkinCss, saveSkinId } from './skin.helper.ts'

const SkinTheme = () => {
  const { kernel } = useShell()
  const skins = useHostState((state) => state.skins)
  const skinId = useHostState((state) => state.skinId)
  const activeSkin = skins[skinId]

  useEffect(() => {
    document.documentElement.dataset.skin = skinId
  }, [skinId])

  useEffect(() => {
    activeSkin
      ?.loadStyles?.()
      .catch((error: unknown) => console.warn(`Skin "${activeSkin.id}" styles failed`, error))
  }, [activeSkin])

  useEffect(() => kernel.events.on('skin:changed', (change) => saveSkinId(change.skinId)), [kernel])

  return Object.values(skins).map((skin) => (
    <style key={skin.id} href={`t3-skin-${skin.id}`} precedence="t3-skin">
      {buildSkinCss(skin)}
    </style>
  ))
}

export { SkinTheme }
