import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

// Run explicitly: node scripts/starship/generate-art.mjs <job-id> [...job-id]
// Completed outputs are never regenerated automatically.
const jobs = JSON.parse(await readFile('docs/game-design/art-jobs.json', 'utf8'))
const selected = process.argv.slice(2)
if (!selected.length || selected.some(id => !jobs.some(job => job.id === id))) {
  throw new Error('Specify valid job IDs from docs/game-design/art-jobs.json.')
}
const key = process.env.GATEWAY_KEY?.trim() || (await readFile(join(homedir(), '.secrets', 'setsail-gateway-key'), 'utf8')).trim()
const base = 'https://projteam-openrouter-proxy-790311698684.asia-east1.run.app'
const directory = 'output/starship-art/generated'
await mkdir(directory, { recursive: true })

async function generate(id) {
  const job = jobs.find(item => item.id === id)
  const metadataPath = `${directory}/${id}.json`
  try {
    await readFile(metadataPath)
    console.log(`${id}: existing result; skipped`)
    return
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  try {
    await readFile(`${directory}/${id}.image`)
    throw new Error(`${id}: image exists without metadata; inspect it before generating again.`)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  const reference = job.reference && await readFile(job.reference)
  const request = {
    model: 'x-ai/grok-imagine-image-2.0', prompt: job.prompt,
    aspect_ratio: job.aspectRatio, resolution: '1K', quality: 'low', n: 1, response_format: 'url',
    ...(reference && { input_references: [{ type: 'image_url', image_url: { url: `data:image/png;base64,${reference.toString('base64')}` } }] }),
  }
  const response = await fetch(`${base}/v1/openrouter/images`, {
    method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(request), redirect: 'error', signal: AbortSignal.timeout(150_000),
  })
  if (!response.ok) throw new Error(`${id}: generation HTTP ${response.status}; check recent usage before retrying.`)
  const result = await response.json()
  const asset = result.data?.[0]
  let bytes, mediaType = asset?.media_type
  if (asset?.url) {
    const url = new URL(asset.url)
    if (url.protocol !== 'https:') throw new Error('Expected HTTPS image URL')
    const download = await fetch(url, { signal: AbortSignal.timeout(60_000) })
    if (!download.ok) throw new Error(`${id}: image download HTTP ${download.status}; generation may already be billed.`)
    mediaType ??= download.headers.get('content-type')?.split(';')[0]
    bytes = Buffer.from(await download.arrayBuffer())
  } else if (asset?.b64_json) bytes = Buffer.from(asset.b64_json, 'base64')
  if (!bytes?.length) throw new Error(`${id}: no image returned`)
  const output = `${directory}/${id}.image`
  await writeFile(output, bytes, { flag: 'wx' })
  await writeFile(metadataPath, JSON.stringify({ id, model: request.model, prompt: job.prompt, reference: job.reference, cost: result.usage?.cost, mediaType, output }, null, 2), { flag: 'wx' })
  console.log(JSON.stringify({ id, output, cost: result.usage?.cost, bytes: bytes.length }))
}

for (let i = 0; i < selected.length; i += 2) {
  const results = await Promise.allSettled(selected.slice(i, i + 2).map(generate))
  for (const result of results) if (result.status === 'rejected') throw result.reason
}
