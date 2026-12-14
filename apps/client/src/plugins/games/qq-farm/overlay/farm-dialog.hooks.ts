import { useCallback } from 'react'
import { handleFarmDialogKey } from './farm-modal.helper.ts'

const triggerDialogClose = (dialog: HTMLDialogElement): void => {
  dialog.querySelector<HTMLButtonElement>('[data-farm-dialog-close]')?.click()
}

const attachModalDialog = (dialog: HTMLDialogElement | null): (() => void) | void => {
  if (!dialog) return
  const opener = document.activeElement
  dialog.showModal()
  const keydown = (event: KeyboardEvent): void =>
    handleFarmDialogKey(event, dialog, () => triggerDialogClose(dialog))
  document.addEventListener('keydown', keydown, true)
  return () => {
    dialog.close()
    document.removeEventListener('keydown', keydown, true)
    if (opener instanceof HTMLElement && opener.isConnected) {
      opener.focus({ preventScroll: true })
    }
  }
}

const attachProductionKeydown = (body: HTMLDivElement | null): (() => void) | void => {
  if (!body) return
  const opener = document.activeElement
  const keydown = (event: KeyboardEvent): void => {
    if (event.target instanceof HTMLElement && event.target.closest('details[open]')) return
    const dialog = body.closest('dialog')
    if (dialog) handleFarmDialogKey(event, dialog, () => triggerDialogClose(dialog))
  }
  document.addEventListener('keydown', keydown, true)
  return () => {
    document.removeEventListener('keydown', keydown, true)
    if (opener instanceof HTMLElement && opener.isConnected) {
      opener.focus({ preventScroll: true })
    }
  }
}

const useProductionDialog = ({
  compactDialog,
  busy,
}: {
  compactDialog: boolean
  busy: boolean
}) => {
  const dialogRef = useCallback(
    (dialog: HTMLDialogElement | null): (() => void) | void => {
      if (!dialog) return
      if (compactDialog) dialog.showModal()
      else dialog.show()
      dialog.querySelector<HTMLButtonElement>('[data-farm-dialog-close]')?.focus({
        preventScroll: true,
      })
      return () => dialog.close()
    },
    [compactDialog],
  )

  const closeButtonRef = useCallback(
    (button: HTMLButtonElement | null): void => {
      if (!button) return
      const dialog = button.closest('dialog')
      if (!dialog) return
      const active = document.activeElement
      const lostFocus = !dialog.contains(active)
      const disabledActive = busy && active instanceof HTMLButtonElement && active.disabled
      if (lostFocus || disabledActive) {
        button.focus({ preventScroll: true })
      }
    },
    [busy],
  )

  return { dialogRef, bodyRef: attachProductionKeydown, closeButtonRef }
}

export { attachModalDialog, useProductionDialog }
