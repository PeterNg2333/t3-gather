const presetSelectionKey = (presetId: string): string => `preset/${presetId}`

const attachGalleryDialog = (dialog: HTMLDialogElement | null) => {
  if (!dialog) return
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
  if (!dialog.open) dialog.showModal()
  return () => {
    if (dialog.open) dialog.close()
    if (opener?.isConnected) opener.focus({ preventScroll: true })
  }
}

export { attachGalleryDialog, presetSelectionKey }
