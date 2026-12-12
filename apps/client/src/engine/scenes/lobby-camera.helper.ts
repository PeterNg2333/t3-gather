const lobbyCameraZoom = (width: number, height: number, preferred: number): number => {
  if (width > 760 && height > 500) return Math.max(1, preferred)
  const compact = Math.max(2, preferred * 1.25)
  return Math.min(compact, Math.max(1.7, (height - 60) / 90))
}

const lobbyFocusOffset = (height: number, zoom: number, seatLift: number): number => {
  const space = Math.max(0, height / 2 - 76)
  const shift = Math.min(space, Math.max(0, 148 - height / 2))
  return shift / zoom + seatLift * Math.max(0, Math.min(1, (400 - height) / 100))
}

export { lobbyCameraZoom, lobbyFocusOffset }
