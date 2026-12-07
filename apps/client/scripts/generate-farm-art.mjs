import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { resolve, join } from 'node:path'

const directory = resolve('../../.state/farm-gemini')
await mkdir(directory, { recursive: true })
const job = process.env.FARM_IMAGE_JOB ?? 'crop-atlas'
if (!['crop-atlas', 'marigold-seedling'].includes(job)) throw new Error('Unknown artwork job.')
const output = join(directory, `${job}.png`)
try {
  await readFile(output)
  throw new Error('The atlas already exists; inspect it before regenerating.')
} catch (error) {
  if (error.code !== 'ENOENT') throw error
}
const key =
  process.env.GATEWAY_KEY?.trim() ||
  (await readFile(join(homedir(), '.secrets', 'setsail-gateway-key'), 'utf8')).trim()
const provider = process.env.FARM_IMAGE_PROVIDER ?? 'openrouter'
if (!['openrouter', 'ucloud'].includes(provider)) throw new Error('Unsupported image provider.')
const model = provider === 'ucloud' ? 'gemini-3.1-flash-image' : 'google/gemini-3.1-flash-image'
const prompt = `Create a production game sprite atlas, exactly 4 columns by 4 rows, 16 separate sprites in evenly sized square cells. No text, labels, grid lines, borders, or watermarks. All cells have a perfectly flat solid magenta #ff00ff background for chroma key extraction. Do not use magenta in the plants. Every sprite stays wholly inside its cell with at least 15% clear margins. Consistent hand-painted 2D cozy farming game art, warm highlights, dark soft outlines, slightly top-down three-quarter view. Not photorealistic. Full plants shown on tiny brown root mounds, no pots. Each row depicts the same plant species. The columns are: small seedling, growing plant before harvest, mature harvest-ready plant, detached harvested produce or cut flowers (no roots). Row 1: cherry tomato, two-leaf sprout, leafy bush with tiny yellow flowers, bush laden with red cherry tomatoes, three plump detached red tomatoes. Row 2: eggplant, seedling, broad-leaf plant with pale purple flowers, plant bearing glossy dark purple eggplants, two detached purple eggplants. Row 3: cosmos, delicate seedling, feathery leaves and closed buds, airy bush with white and coral-pink cosmos flowers and yellow centers, small bouquet of white and coral-pink cosmos. Row 4: marigold, seedling, serrated-leaf bush with green buds, rounded orange and golden double blooms, three detached orange marigold flower heads. Four clearly different growth stages within each row. Consistent baseline and mature plant sizes, generous separation. Reference horticulture: tomato plants develop yellow flowers then red fruit; eggplants have broad leaves and purple fruit; cosmos have feathery foliage and daisy flowers; marigolds have compact orange ruffled blooms.`
const jobPrompt =
  job === 'marigold-seedling'
    ? 'One single tiny marigold seedling, exactly four small bright green serrated leaves on a short stem emerging from a tiny brown root mound. NO flowers, NO buds. A freshly sprouted seedling only. Hand-painted cozy 2D farm game sprite, soft dark outlines, warm highlights, slightly top-down view. Centered with generous clear margins, flat solid magenta #ff00ff background for chroma key extraction. No text, labels, grid, container, or pot. Square image.'
    : prompt
const response = await fetch(
  `https://projteam-openrouter-proxy-790311698684.asia-east1.run.app/v1/chat/completions/${provider}`,
  {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages: [{ role: 'user', content: jobPrompt }],
      modalities: ['image', 'text'],
      image_config: { aspect_ratio: '1:1', image_size: '2K' },
    }),
    signal: AbortSignal.timeout(240000),
    redirect: 'error',
  },
)
if (!response.ok) {
  const detail = (await response.text()).replaceAll(key, '[redacted]').slice(0, 1000)
  throw new Error(`Gemini generation HTTP ${response.status}: ${detail}`)
}
const result = await response.json()
await writeFile(join(directory, `${job}-response.json`), JSON.stringify(result))
const message = result.choices?.[0]?.message
const url =
  message?.images?.[0]?.image_url?.url ??
  (Array.isArray(message?.content)
    ? message.content.find((part) => part.type === 'image_url')?.image_url?.url
    : /data:image\/png;base64,[A-Za-z0-9+/=]+/.exec(message?.content ?? '')?.[0])
if (!url?.startsWith('data:image/')) {
  console.log(
    JSON.stringify({
      keys: Object.keys(result),
      messageKeys: Object.keys(message ?? {}),
      error: result.error,
      usage: result.usage,
    }),
  )
  throw new Error('Gemini response saved for inspection; no automatic retry.')
}
await writeFile(output, Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'), { flag: 'wx' })
await writeFile(
  join(directory, `${job}-generation.json`),
  JSON.stringify(
    { model, returnedModel: result.model, prompt: jobPrompt, usage: result.usage, output },
    null,
    2,
  ),
)
console.log(JSON.stringify({ output, model: result.model, cost: result.usage?.cost }))
