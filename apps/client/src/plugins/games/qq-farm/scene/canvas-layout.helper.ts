const FARM_CANVAS = { width: 1280, height: 720 } as const
const farmCanvasLayout = (width: number, height: number) => {
  const scale = Math.max(0.01, Math.min(width / FARM_CANVAS.width, height / FARM_CANVAS.height))
  return {
    scale,
    left: (width - FARM_CANVAS.width * scale) / 2,
    top: (height - FARM_CANVAS.height * scale) / 2,
    compact: width < 900 || height < 520,
  }
}
export { FARM_CANVAS, farmCanvasLayout }
