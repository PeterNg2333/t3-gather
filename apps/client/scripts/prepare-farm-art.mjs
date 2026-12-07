import { SpriteCutout } from './sprite-cutout.helper.mjs'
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
  const { pixels, left, top, width, height } = new SpriteCutout(image, rect).extract()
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
  ;['seedling', 'growing', 'mature', 'harvest'].forEach((label, stage) => {
    if (crop === 'marigold' && stage === 0) return
    const w = atlas.width / 8,
      h = atlas.height / 4
    exportSprite(
      atlas,
      { x: columns[stage] * w + 5, y: row * h + 5, w: w - 10, h: h - 10 },
      `${crop}-${label}`,
    )
  })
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
