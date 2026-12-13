const lobbyCameraZoom = (width: number, height: number, preferred: number): number => {
  if (width > 760 && height > 500) return Math.max(1, preferred)
  const compact = Math.max(2, preferred * 1.25)
  const available = height - 114
  if (available > 0 && height < 240) return Math.max(1, available / 76)
  return Math.min(compact, Math.max(1.7, (height - 60) / 90))
}

const lobbyFollowLerp = (height: number): number => (height < 300 ? 1 : height <= 500 ? 0.4 : 0.12)

const lobbyTopInset = (width: number): number => Math.min(52, Math.max(39, 0.072 * width)) + 3

const lobbyComposerInset = (width: number): number => (width <= 400 ? 68 : 76)

const lobbyFocusOffset = (
  height: number,
  zoom: number,
  seatLift: number,
  bottomInset: number,
): number => {
  const tapRoom = Math.min(16, Math.max(0, height - bottomInset - 46 - 58 * zoom))
  const space = Math.max(0, height / 2 - bottomInset - tapRoom)
  const headroom = 54 + 78 * zoom
  const shift = Math.min(space, Math.max(0, headroom - height / 2))
  return shift / zoom + seatLift * Math.max(0, Math.min(1, (400 - height) / 100))
}

export { lobbyCameraZoom, lobbyComposerInset, lobbyFocusOffset, lobbyFollowLerp, lobbyTopInset }
