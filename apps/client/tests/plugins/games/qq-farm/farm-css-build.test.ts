import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { expect, test } from 'vitest'

const stylesheet = (name: string): string =>
  fileURLToPath(new URL(`../../../../src/plugins/games/qq-farm/overlay/${name}`, import.meta.url))

const productionCss = async (file: string): Promise<string> => {
  const result = await build({
    configFile: false,
    logLevel: 'silent',
    build: { write: false, rolldownOptions: { input: file } },
  })
  const outputs = [result].flat().flatMap((bundle) => ('output' in bundle ? bundle.output : []))
  return outputs
    .flatMap((item) =>
      item.type === 'asset' && item.fileName.endsWith('.css') ? [String(item.source)] : [],
    )
    .join('')
}

const individualTransforms = (css: string): number =>
  css.replace(/\/\*[\s\S]*?\*\//g, '').match(/[{;]\s*(?:translate|rotate|scale)\s*:/g)?.length ?? 0

test.each(['farm-canvas.css', 'farm-production.css'])(
  'the production build of %s keeps every translate, rotate and scale',
  async (name) => {
    const file = stylesheet(name)
    const source = readFileSync(file, 'utf8')
    expect(
      individualTransforms(await productionCss(file)),
      'the minifier drops translate, rotate or scale when transform follows it; put the offset inside transform',
    ).toBe(individualTransforms(source))
  },
)

test('the production build keeps the windmill sails centered on the hub', async () => {
  const css = await productionCss(stylesheet('farm-canvas.css'))
  const rule = /\.farm-decor-sails\{([^}]*)\}/.exec(css)?.[1]
  expect(rule).toMatch(/transform:translate\(-50%,\s*-50%\)\s*matrix\(/)
})

test('the rainy weather overlay renders falling raindrop layers instead of full-screen stripes', async () => {
  const css = await productionCss(stylesheet('farm-canvas.css'))
  const base = /\.farm-weather-overlay\[data-weather=['"]?rainy['"]?\]\{([^}]*)\}/.exec(css)?.[1]
  expect(base).toBeDefined()
  expect(base).not.toContain('repeating-linear-gradient')
  expect(css).toContain('farm-weather-rain-near')
  expect(css).toContain('farm-weather-rain-far')
})
