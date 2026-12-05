import { mkdir, writeFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'

const assetsDirectory = 'web/src/games/farm/assets'
const sourceDirectory = 'output/farm-art/generated'
const reviewDirectory = 'output/farm-art/processed'
await mkdir(assetsDirectory, { recursive: true })
await mkdir(reviewDirectory, { recursive: true })

function run(command, args, input) {
  const result = spawnSync(command, args, { input, maxBuffer: 64 * 1024 * 1024, windowsHide: true })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`${command}: ${result.stderr.toString()}`)
  return result.stdout
}

function dimensions(file) {
  return JSON.parse(run('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'json', file])).streams[0]
}

function decode(file) {
  const { width, height } = dimensions(file)
  const rgba = run('ffmpeg', ['-v', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'])
  return { width, height, rgba }
}

function removeMatte(image) {
  const pixels = image.rgba
  const background = new Uint8Array(image.width * image.height)
  // Classify the matte independently in enclosed gaps between leaves as well.
  // The green threshold preserves pale highlights on the red radish.
  for (let index = 0; index < background.length; index++) {
    const offset = index * 4
    const red = pixels[offset]
    const green = pixels[offset + 1]
    const blue = pixels[offset + 2]
    background[index] = Number(green < 65 && Math.min(red, blue) - green > 60 && Math.abs(red - blue) < 90)
  }
  for (let offset = 0; offset < pixels.length; offset += 4) {
    const index = offset / 4
    if (background[index]) { pixels.fill(0, offset, offset + 4); continue }
    const x = index % image.width
    const y = Math.floor(index / image.width)
    let edge = false
    for (let row = Math.max(0, y - 2); row <= Math.min(image.height - 1, y + 2); row++) {
      for (let column = Math.max(0, x - 2); column <= Math.min(image.width - 1, x + 2); column++) {
        edge ||= Boolean(background[row * image.width + column])
      }
    }
    if (!edge) continue
    const red = pixels[offset]
    const green = pixels[offset + 1]
    const blue = pixels[offset + 2]
    const magenta = Math.min(red, blue) - green
    if (magenta <= 8 || Math.abs(red - blue) >= 150) continue
    const alpha = Math.max(0, Math.min(1, 1 - (magenta - 8) / 34))
    pixels[offset + 3] = Math.round(pixels[offset + 3] * alpha)
    // Remove the magenta contribution from antialiased foreground edges.
    pixels[offset] = alpha ? Math.max(0, Math.round((red - 255 * (1 - alpha)) / alpha)) : 0
    pixels[offset + 1] = alpha ? Math.min(255, Math.round(green / alpha)) : 0
    pixels[offset + 2] = alpha ? Math.max(0, Math.round((blue - 255 * (1 - alpha)) / alpha)) : 0
  }
  return image
}

function bounds(image, region) {
  const box = { left: region.right, top: region.bottom, right: -1, bottom: -1 }
  for (let y = region.top; y < region.bottom; y++) {
    for (let x = region.left; x < region.right; x++) {
      if (image.rgba[(y * image.width + x) * 4 + 3] < 32) continue
      box.left = Math.min(box.left, x)
      box.top = Math.min(box.top, y)
      box.right = Math.max(box.right, x + 1)
      box.bottom = Math.max(box.bottom, y + 1)
    }
  }
  if (box.right < 0) throw new Error('An expected farm sprite is empty.')
  return { ...box, width: box.right - box.left, height: box.bottom - box.top }
}

function extract(image, box, width = box.width + 16, height = box.height + 16) {
  const rgba = Buffer.alloc(width * height * 4)
  const left = Math.floor((width - box.width) / 2)
  const top = height - box.height - 8
  for (let row = 0; row < box.height; row++) {
    const start = ((box.top + row) * image.width + box.left) * 4
    image.rgba.copy(rgba, ((top + row) * width + left) * 4, start, start + box.width * 4)
  }
  return { rgba, width, height }
}

function findRowBreak(image, fraction) {
  const target = Math.round(image.height * fraction)
  const radius = Math.round(image.height * 0.10)
  let best = target
  let bestCount = Infinity
  // Generated sheets can have uneven rows. Split through the emptiest nearby gutter.
  for (let y = target - radius; y <= target + radius; y++) {
    let count = 0
    for (let x = 0; x < image.width; x++) {
      if (image.rgba[(y * image.width + x) * 4 + 3] >= 32) count++
    }
    if (count < bestCount || (count === bestCount && Math.abs(y - target) < Math.abs(best - target))) {
      best = y
      bestCount = count
    }
  }
  return best
}

function writePng(image, file) {
  run('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pixel_format', 'rgba', '-video_size',
    `${image.width}x${image.height}`, '-i', '-', '-frames:v', '1', file], image.rgba)
}

const report = { assets: [], cropRows: [] }
function writeAsset(name, image, outputWidth) {
  const file = `${assetsDirectory}/${name}.webp`
  run('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pixel_format', 'rgba', '-video_size',
    `${image.width}x${image.height}`, '-i', '-', '-vf', `scale=${outputWidth}:-2:flags=lanczos`,
    '-frames:v', '1', '-c:v', 'libwebp', '-quality', '90', file], image.rgba)
  report.assets.push({ file, ...dimensions(file), alpha: true })
}

const background = `${assetsDirectory}/farm-background.webp`
run('ffmpeg', ['-v', 'error', '-y', '-i', `${sourceDirectory}/farm-background.image`,
  '-vf', 'scale=1408:-2:flags=lanczos', '-frames:v', '1', '-c:v', 'libwebp', '-quality', '84', background])
report.assets.push({ file: background, ...dimensions(background), alpha: false })

const plot = removeMatte(decode(`${sourceDirectory}/farm-plot.image`))
const plotBounds = bounds(plot, { left: 0, top: 0, right: plot.width, bottom: plot.height })
const plotFrame = extract(plot, plotBounds)
writePng(plotFrame, `${reviewDirectory}/farm-plot.png`)
writeAsset('farm-plot', plotFrame, 320)

const crops = removeMatte(decode(`${sourceDirectory}/farm-crops.image`))
writePng(crops, `${reviewDirectory}/farm-crops-keyed.png`)
const rowEdges = [0, findRowBreak(crops, 1 / 3), findRowBreak(crops, 2 / 3), crops.height]
const cropNames = ['radish', 'carrot', 'sunflower']
const stages = ['seedling', 'growing', 'mature']
const cropBoxes = []
for (let row = 0; row < cropNames.length; row++) {
  for (let column = 0; column < stages.length; column++) {
    const region = {
      left: Math.floor(crops.width * column / 3), right: Math.floor(crops.width * (column + 1) / 3),
      top: rowEdges[row], bottom: rowEdges[row + 1],
    }
    cropBoxes.push({ name: `${cropNames[row]}-${stages[column]}`, ...bounds(crops, region) })
  }
}
const frameWidth = Math.max(...cropBoxes.map(box => box.width)) + 16
const frameHeight = Math.max(...cropBoxes.map(box => box.height)) + 16
for (const box of cropBoxes) writeAsset(box.name, extract(crops, box, frameWidth, frameHeight), 192)
report.cropRows = rowEdges

const icons = removeMatte(decode(`${sourceDirectory}/farm-icons.image`))
writePng(icons, `${reviewDirectory}/farm-icons-keyed.png`)
for (const [index, name] of ['coin', 'basket'].entries()) {
  const region = { left: Math.floor(icons.width * index / 2), right: Math.floor(icons.width * (index + 1) / 2), top: 0, bottom: icons.height }
  writeAsset(name, extract(icons, bounds(icons, region)), 80)
}
await writeFile(`${reviewDirectory}/report.json`, JSON.stringify(report, null, 2) + '\n')
console.log(JSON.stringify(report, null, 2))
