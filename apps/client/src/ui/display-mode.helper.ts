type DisplayMode = 'webpage' | 'preview'

const readDisplayMode = (): DisplayMode =>
  new URLSearchParams(window.location.search).get('display') === 'preview' ? 'preview' : 'webpage'

const applyDisplayMode = (mode: DisplayMode): void => {
  document.documentElement.dataset.gatherDisplay = mode
}

const changeDisplayMode = (mode: DisplayMode): void => {
  const url = new URL(window.location.href)
  if (mode === 'preview') url.searchParams.set('display', mode)
  else url.searchParams.delete('display')
  window.history.replaceState(window.history.state, '', url)
  applyDisplayMode(mode)
  window.dispatchEvent(new Event('resize'))
}

export { readDisplayMode, applyDisplayMode, changeDisplayMode }
export type { DisplayMode }
