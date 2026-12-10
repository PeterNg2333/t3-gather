import type Phaser from 'phaser'

const stonePixels = (pixels: Uint8ClampedArray): void => {
  for (let offset = 0; offset < pixels.length; offset += 4) {
    const light = pixels[offset] * 0.299 + pixels[offset + 1] * 0.587 + pixels[offset + 2] * 0.114
    const grain = (((offset / 4) % 7) - 3) * 2
    const value = Math.round(70 + light * 0.62 + grain)
    pixels[offset] = value
    pixels[offset + 1] = value
    pixels[offset + 2] = value
  }
}

const createStoneTexture = (
  scene: Phaser.Scene,
  key: string,
  frame: Phaser.Textures.Frame,
): boolean => {
  const source = frame.source.image
  if (!source || frame.cutWidth <= 0 || frame.cutHeight <= 0) return false
  const texture = scene.textures.createCanvas(key, 40, 48)
  if (!texture) return false
  try {
    const context = texture.context
    const scale = Math.min(40 / frame.cutWidth, 48 / frame.cutHeight)
    const width = Math.round(frame.cutWidth * scale)
    const height = Math.round(frame.cutHeight * scale)
    context.imageSmoothingEnabled = false
    context.drawImage(
      source,
      frame.cutX,
      frame.cutY,
      frame.cutWidth,
      frame.cutHeight,
      Math.floor((40 - width) / 2),
      48 - height,
      width,
      height,
    )
    const image = context.getImageData(0, 0, 40, 48)
    stonePixels(image.data)
    let lastOpaquePixel = -1
    for (let offset = 3; offset < image.data.length; offset += 4)
      if (image.data[offset] > 0) lastOpaquePixel = (offset - 3) / 4
    if (lastOpaquePixel < 0) {
      scene.textures.remove(key)
      return false
    }
    const footOffset = 47 - Math.floor(lastOpaquePixel / 40)
    context.clearRect(0, 0, 40, 48)
    context.putImageData(image, 0, footOffset)
    texture.refresh()
    return true
  } catch {
    scene.textures.remove(key)
    return false
  }
}

export { createStoneTexture, stonePixels }
