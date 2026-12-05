import { readFile, writeFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'

const jobs = JSON.parse(await readFile('docs/game-design/art-jobs.json', 'utf8'))
const output = 'web/src/games/starship/assets'
function run(command, args, input) {
  const result = spawnSync(command, args, { input, maxBuffer: 32 * 1024 * 1024, windowsHide: true })
  if (result.status !== 0) throw new Error(`${command}: ${result.stderr.toString()}`)
  return result.stdout
}

const selected = process.argv.slice(2)
if (selected.some(id => !jobs.some(job => job.id === id))) throw new Error('Unknown art job ID')
for (const job of jobs.filter(job => !selected.length || selected.includes(job.id))) {
  const source = `output/starship-art/generated/${job.id}.image`
  if (!job.reference) {
    run('ffmpeg', ['-v', 'error', '-y', '-i', source, '-frames:v', '1', '-c:v', 'libwebp', '-quality', '90', `${output}/${job.id}.webp`])
    continue
  }
  const info = JSON.parse(run('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'json', source]).toString()).streams[0]
  const width = info.width, height = info.height, cellWidth = width / 2
  const rgba = run('ffmpeg', ['-v', 'error', '-i', source, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'])
  // Remove the saturated magenta production matte, including its darker shadows.
  for (let offset = 0; offset < rgba.length; offset += 4) {
    const r = rgba[offset], g = rgba[offset + 1], b = rgba[offset + 2]
    if (job.matte === 'strict-magenta') {
      const distance = Math.sqrt((255 - r) ** 2 + g ** 2 + (255 - b) ** 2) / Math.sqrt(3 * 255 ** 2)
      rgba[offset + 3] = Math.round(rgba[offset + 3] * Math.max(0, Math.min(1, (distance - 0.1) / 0.08)))
      continue
    }
    if (job.matte === 'black') rgba[offset + 3] = Math.round(255 * Math.max(0, Math.min(1, (Math.max(r, g, b) - 8) / 12)))
    const matte = Math.min(r, b) - g
    if (matte > 8 && Math.abs(r - b) < 150) rgba[offset + 3] = Math.round(255 * Math.max(0, 1 - (matte - 8) / 34))
  }
  let splitY = height / 2, bestCount = Infinity
  for (let y = Math.floor(height * .45); y < height * .55; y++) {
    let count = 0
    for (let x = 0; x < width; x++) if (rgba[(y * width + x) * 4 + 3] >= 100) count++
    if (count < bestCount || (count === bestCount && Math.abs(y - height / 2) < Math.abs(splitY - height / 2))) { splitY = y; bestCount = count }
  }
  const boxes = [0, 1, 2, 3].map(index => {
    const ox = index % 2 * cellWidth, oy = index < 2 ? 0 : splitY
    const cellHeight = index < 2 ? splitY : height - splitY
    let left = cellWidth, top = cellHeight, right = 0, bottom = 0
    for (let y = 0; y < cellHeight; y++) for (let x = 0; x < cellWidth; x++) {
      if (rgba[((y + oy) * width + x + ox) * 4 + 3] < 100) continue
      left = Math.min(left, x); top = Math.min(top, y); right = Math.max(right, x); bottom = Math.max(bottom, y)
    }
    return { ox, oy, left, top, right, bottom, width: right - left + 1, height: bottom - top + 1 }
  })
  const frameWidth = Math.max(...boxes.map(box => box.width)) + 16
  const frameHeight = Math.max(...boxes.map(box => box.height)) + 16
  const poses = ['idle', 'idle-alt', 'attack', 'hit']
  for (const [index, box] of boxes.entries()) {
    const frame = Buffer.alloc(frameWidth * frameHeight * 4)
    const dx = Math.floor((frameWidth - box.width) / 2), dy = frameHeight - box.height - 8
    for (let y = 0; y < box.height; y++) {
      const start = ((box.oy + box.top + y) * width + box.ox + box.left) * 4
      rgba.copy(frame, ((dy + y) * frameWidth + dx) * 4, start, start + box.width * 4)
    }
    run('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pixel_format', 'rgba', '-video_size', `${frameWidth}x${frameHeight}`, '-i', '-', '-frames:v', '1', '-c:v', 'libwebp', '-lossless', '1', `${output}/${job.id}-${poses[index]}.webp`], frame)
  }
  run('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pixel_format', 'rgba', '-video_size', `${width}x${height}`, '-i', '-', '-frames:v', '1', `output/starship-art/generated/${job.id}-sheet.png`], rgba)
  console.log(JSON.stringify({ id: job.id, frameWidth, frameHeight, boxes }))
}
const artPath = 'web/src/games/starship/content/art.json'
const art = JSON.parse(await readFile(artPath, 'utf8'))
for (const id of ['blazing-ape', 'bean-sprout', 'mushroom-boss']) art[id].facing = 'left'
await writeFile(artPath, JSON.stringify(art, null, 2) + '\n')
