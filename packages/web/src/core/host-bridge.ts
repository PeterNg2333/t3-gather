type DocumentPiPApi = {
  requestWindow: (options?: { width?: number; height?: number }) => Promise<Window>
}

const openPopoutWindow = async (): Promise<'pip' | 'popup' | 'blocked'> => {
  try {
    const pipApi = (window as unknown as { documentPictureInPicture?: DocumentPiPApi }).documentPictureInPicture
    if (pipApi && typeof pipApi.requestWindow === 'function') {
      const pipWin = await pipApi.requestWindow({ width: 420, height: 560 })
      const doc = pipWin.document
      doc.body.style.margin = '0'
      doc.body.style.height = '100vh'
      doc.body.style.background = '#071426'
      const frame = doc.createElement('iframe')
      frame.src = location.href
      frame.style.border = '0'
      frame.style.width = '100%'
      frame.style.height = '100%'
      frame.title = 'T3 Gather Pop-Out'
      doc.body.appendChild(frame)
      return 'pip'
    }
  } catch {
    // Fall back cleanly to standard popup window.
  }

  try {
    const win = window.open(
      location.href,
      't3-gather-popout',
      'popup=yes,width=420,height=560',
    )
    return win ? 'popup' : 'blocked'
  } catch {
    return 'blocked'
  }
}

export { openPopoutWindow }
