const containFarmModalTab = (panel: HTMLElement, event: KeyboardEvent): void => {
  if (event.key !== 'Tab') return
  const buttons = [
    ...panel.querySelectorAll<HTMLElement>(
      'button:not(:disabled), [href], input, select, [tabindex="0"]',
    ),
  ].filter((node) => node.getClientRects().length > 0)
  const first = buttons[0]
  const last = buttons.at(-1)
  if (
    event.shiftKey &&
    (document.activeElement === first || !panel.contains(document.activeElement))
  ) {
    event.preventDefault()
    last?.focus()
  }
  if (
    !event.shiftKey &&
    (document.activeElement === last || !panel.contains(document.activeElement))
  ) {
    event.preventDefault()
    first?.focus()
  }
}

const cancelFarmDialog = (panel: HTMLElement, close: () => void) => {
  const back = panel.querySelector<HTMLButtonElement>(
    '[data-farm-confirm] [data-farm-confirm-cancel]',
  )
  if (back) back.click()
  else close()
}

const handleFarmDialogKey = (event: KeyboardEvent, panel: HTMLElement, close: () => void) => {
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    cancelFarmDialog(panel, close)
    return
  }
  if (event.key === 'Tab')
    containFarmModalTab(panel.querySelector<HTMLElement>('[data-farm-confirm]') ?? panel, event)
}
export { containFarmModalTab, cancelFarmDialog, handleFarmDialogKey }
