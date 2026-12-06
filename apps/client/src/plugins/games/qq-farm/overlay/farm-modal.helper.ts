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

export { containFarmModalTab }
