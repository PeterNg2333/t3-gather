const lobbyCameraZoom = (width: number, height: number, preferred: number): number =>
  width <= 760 || height <= 500 ? Math.max(2, preferred * 1.25) : Math.max(1, preferred)

export { lobbyCameraZoom }
