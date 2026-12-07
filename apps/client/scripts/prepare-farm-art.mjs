import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'

const source = resolve('../../.state/farm-gemini')
const destination = resolve('src/plugins/games/qq-farm/assets')
const run = (command, args, input) => {
  const result = spawnSync(command, args, { input, maxBuffer: 64 * 1024 * 1024, windowsHide: true })
  if (result.error || result.status !== 0) throw result.error ?? new Error(result.stderr.toString())
  return result.stdout
}
const decode = (file) => {
  const { width, height } = JSON.parse(
    run('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'json', file]),
  ).streams[0]
  return {
    width,
    height,
    rgba: run('ffmpeg', ['-v', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-']),
  }
}
const exportSprite = (image, rect, name) => {
  const pixels = Buffer.alloc(rect.w * rect.h * 4)
  const matte = new Uint8Array(rect.w * rect.h)
  const candidates = new Uint8Array(rect.w * rect.h)
  const queue = []
  for (let y = 0; y < rect.h; y++)
    for (let x = 0; x < rect.w; x++) {
      const start = ((y + rect.y) * image.width + x + rect.x) * 4
      const to = (y * rect.w + x) * 4
      const [r, g, b] = image.rgba.subarray(start, start + 3)
      image.rgba.copy(pixels, to, start, start + 4)
      const index = y * rect.w + x
      candidates[index] = Number(
        g < 110 && Math.min(r, b) > 70 && Math.min(r, b) - g > 35 && Math.abs(r - b) < 120,
      )
      if (
        candidates[index] &&
        (x === 0 || y === 0 || x === rect.w - 1 || y === rect.h - 1 || Math.min(r, b) > 180)
      ) {
        matte[index] = 1
        queue.push(index)
      }
    }
  for (let head = 0; head < queue.length; head++) {
    const index = queue[head]
    for (const next of [
      index - rect.w,
      index + rect.w,
      ...(index % rect.w ? [index - 1] : []),
      ...(index % rect.w < rect.w - 1 ? [index + 1] : []),
    ]) {
      if (next >= 0 && next < matte.length && candidates[next] && !matte[next]) {
        matte[next] = 1
        queue.push(next)
      }
    }
  }
  let left = rect.w,
    top = rect.h,
    right = 0,
    bottom = 0
  const visited = new Uint8Array(matte.length)
  for (let start = 0; start < matte.length; start++) {
    if (matte[start] || visited[start]) continue
    const component = [start]
    visited[start] = 1
    let edge = false
    for (let head = 0; head < component.length; head++) {
      const index = component[head]
      const x = index % rect.w,
        y = Math.floor(index / rect.w)
      edge ||= x === 0 || y === 0 || x === rect.w - 1 || y === rect.h - 1
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx,
            ny = y + dy,
            next = ny * rect.w + nx
          if (nx < 0 || ny < 0 || nx >= rect.w || ny >= rect.h || visited[next] || matte[next])
            continue
          visited[next] = 1
          component.push(next)
        }
    }
    if (edge && component.length < rect.w * rect.h * 0.05)
      for (const index of component) matte[index] = 1
  }
  for (let index = 0; index < matte.length; index++) {
    if (matte[index]) {
      pixels.fill(0, index * 4, index * 4 + 4)
      continue
    }
    const x = index % rect.w,
      y = Math.floor(index / rect.w)
    left = Math.min(left, x)
    right = Math.max(right, x)
    top = Math.min(top, y)
    bottom = Math.max(bottom, y)
  }
  const width = right - left + 1,
    height = bottom - top + 1
  const ratio =
    name === 'marigold-seedling'
      ? Math.min(90 / width, 110 / height)
      : Math.min(176 / rect.w, 232 / rect.h)
  const filter = `crop=${width}:${height}:${left}:${top},scale=${Math.round(width * ratio)}:${Math.round(height * ratio)},pad=184:248:(ow-iw)/2:oh-ih-8:color=0x00000000`
  run(
    'ffmpeg',
    [
      '-v',
      'error',
      '-f',
      'rawvideo',
      '-pixel_format',
      'rgba',
      '-video_size',
      `${rect.w}x${rect.h}`,
      '-i',
      '-',
      '-vf',
      filter,
      '-frames:v',
      '1',
      '-c:v',
      'libwebp',
      '-lossless',
      '1',
      '-y',
      `${destination}/${name}.webp`,
    ],
    pixels,
  )
}
await mkdir(destination, { recursive: true })
const atlas = decode(`${source}/crop-atlas.png`)
for (const [row, crop] of ['tomato', 'eggplant', 'cosmos', 'marigold'].entries()) {
  const columns = [0, 2, row < 2 ? 4 : 5, 7]
  for (const [stage, label] of ['seedling', 'growing', 'mature', 'harvest'].entries()) {
    if (crop === 'marigold' && stage === 0) continue
    const w = atlas.width / 8,
      h = atlas.height / 4
    exportSprite(
      atlas,
      { x: columns[stage] * w + 5, y: row * h + 5, w: w - 10, h: h - 10 },
      `${crop}-${label}`,
    )
  }
}
const sprout = decode(`${source}/marigold-seedling.png`)
exportSprite(sprout, { x: 0, y: 0, w: sprout.width, h: sprout.height }, 'marigold-seedling')
const result = JSON.parse(
  await readFile(`${source}/crop-atlas-response.json`, 'utf8').catch(() =>
    readFile(`${source}/response.json`, 'utf8'),
  ),
)
const script = await readFile('scripts/generate-farm-art.mjs', 'utf8')
const prompt = /const prompt = `([\s\S]*?)`/.exec(script)?.[1]
const seedling = JSON.parse(await readFile(`${source}/marigold-seedling-generation.json`, 'utf8'))
await writeFile(
  `${destination}/gemini-generation.json`,
  JSON.stringify(
    {
      model: result.model,
      provider: 'UCloud',
      generatedDate: '2026-12-07 JST',
      prompt,
      seedling: { model: seedling.returnedModel, prompt: seedling.prompt },
      processing:
        'Observed atlas: 8 columns x 4 rows. Selected columns 1, 3, 5, 8 for vegetables and 1, 3, 6, 8 for flowers to avoid artwork crossing cell borders; removed matte and borders; exported transparent WebP at 184x248. Marigold seedling generated separately.',
    },
    null,
    2,
  ) + '\n',
)
console.log('Prepared 16 Gemini crop sprites.')
