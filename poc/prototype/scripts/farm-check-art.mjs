import { spawnSync } from 'node:child_process'

function run(command, args) {
  const result = spawnSync(command, args, { maxBuffer: 64 * 1024 * 1024, windowsHide: true })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(result.stderr.toString())
  return result.stdout
}

function inspect(file) {
  const { streams: [image] } = JSON.parse(run('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'json', file]))
  const pixels = run('ffmpeg', ['-v', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'])
  let transparent = 0
  let visible = 0
  let magenta = 0
  for (let offset = 0; offset < pixels.length; offset += 4) {
    if (pixels[offset + 3] < 10) { transparent++; continue }
    visible++
    const red = pixels[offset]
    const green = pixels[offset + 1]
    const blue = pixels[offset + 2]
    if (Math.min(red, blue) - green > 20 && Math.abs(red - blue) < 90) magenta++
  }
  if (!visible) throw new Error('Empty farm asset: ' + file)
  return { file, width: image.width, height: image.height, transparent, visible, magenta }
}

const files = process.argv.slice(2)
if (!files.length) throw new Error('Pass the farm asset paths to inspect.')
for (const file of files) console.log(JSON.stringify(inspect(file)))
