const outsideDialog = (dialog: HTMLDialogElement, x: number, y: number): boolean => {
  const bounds = dialog.getBoundingClientRect()
  return x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom
}

const containDialogTab = (
  dialog: HTMLDialogElement,
  event: Pick<KeyboardEvent, 'key' | 'shiftKey' | 'preventDefault'>,
): void => {
  if (event.key !== 'Tab') return
  const selector =
    'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex], [contenteditable="true"], summary'
  const tabbable = Array.from(dialog.querySelectorAll<HTMLElement>(selector)).filter(
    (element) =>
      element.tabIndex >= 0 &&
      element.getClientRects().length > 0 &&
      getComputedStyle(element).visibility !== 'hidden' &&
      !element.closest('[inert]'),
  )
  event.preventDefault()
  if (tabbable.length === 0) {
    dialog.focus()
    return
  }
  const current = tabbable.findIndex((element) => element === document.activeElement)
  if (current < 0) {
    tabbable[event.shiftKey ? tabbable.length - 1 : 0].focus()
    return
  }
  const direction = event.shiftKey ? -1 : 1
  tabbable[(current + direction + tabbable.length) % tabbable.length].focus()
}

export { outsideDialog, containDialogTab }
