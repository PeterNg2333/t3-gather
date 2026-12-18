type DisplayMode = 'webpage' | 'preview'

const readDisplayMode = (): DisplayMode =>
  new URLSearchParams(window.location.search).get('display') === 'preview' ? 'preview' : 'webpage'

const applyDisplayMode = (mode: DisplayMode): void => {
  document.documentElement.dataset.gatherDisplay = mode
}

export { readDisplayMode, applyDisplayMode }
export type { DisplayMode }
