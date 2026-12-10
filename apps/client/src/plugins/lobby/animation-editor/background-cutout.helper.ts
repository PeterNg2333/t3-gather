interface CutoutResult {
  pixels: Uint8ClampedArray
  removedPixels: number
}

const channelMedian = (values: number[]): number => {
  values.sort((a, b) => a - b)
  return values[Math.floor(values.length / 2)]
}

const backgroundColor = (
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
): { color: readonly [number, number, number]; tolerance: number } | null => {
  const samples: number[] = []
  const step = Math.max(1, Math.floor(Math.min(width, height) / 64))
  for (let x = 0; x < width; x += step) {
    samples.push(x, (height - 1) * width + x)
  }
  for (let y = 0; y < height; y += step) {
    samples.push(y * width, y * width + width - 1)
  }
  const opaque = samples.filter((index) => pixels[index * 4 + 3] >= 250)
  if (opaque.length < samples.length * 0.9) return null
  const color = [0, 1, 2].map((channel) =>
    channelMedian(opaque.map((index) => pixels[index * 4 + channel])),
  ) as [number, number, number]
  const distances = opaque
    .map((index) =>
      Math.max(...color.map((value, channel) => Math.abs(pixels[index * 4 + channel] - value))),
    )
    .sort((a, b) => a - b)
  const spread = distances[Math.floor(distances.length * 0.95)]
  if (spread > 18 || distances.filter((distance) => distance <= 18).length < opaque.length * 0.9)
    return null
  return { color, tolerance: Math.max(12, Math.min(24, spread + 6)) }
}

const cutSolidBackground = async (
  input: Uint8ClampedArray,
  width: number,
  height: number,
): Promise<CutoutResult | null> => {
  const reference = backgroundColor(input, width, height)
  if (!reference) return null
  const count = width * height
  const seen = new Uint8Array(count)
  const queue = new Uint32Array(count)
  let head = 0
  let tail = 0
  const visit = (index: number) => {
    if (seen[index]) return
    seen[index] = 1
    const offset = index * 4
    if (input[offset + 3] < 250) return
    if (
      Math.abs(input[offset] - reference.color[0]) > reference.tolerance ||
      Math.abs(input[offset + 1] - reference.color[1]) > reference.tolerance ||
      Math.abs(input[offset + 2] - reference.color[2]) > reference.tolerance
    )
      return
    queue[tail++] = index
  }
  for (let x = 0; x < width; x += 1) {
    visit(x)
    visit((height - 1) * width + x)
  }
  for (let y = 0; y < height; y += 1) {
    visit(y * width)
    visit(y * width + width - 1)
  }
  while (head < tail) {
    const index = queue[head++]
    const x = index % width
    if (x > 0) visit(index - 1)
    if (x + 1 < width) visit(index + 1)
    if (index >= width) visit(index - width)
    if (index + width < count) visit(index + width)
    if (head % 131072 === 0) await new Promise<void>((resolve) => setTimeout(resolve, 0))
  }
  if (tail < count * 0.05 || tail > count * 0.99) return null
  for (let index = 0; index < tail; index += 1) {
    const offset = queue[index] * 4
    input[offset] = 0
    input[offset + 1] = 0
    input[offset + 2] = 0
    input[offset + 3] = 0
  }
  return { pixels: input, removedPixels: tail }
}

export { cutSolidBackground, type CutoutResult }
