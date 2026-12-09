import { readFileSync } from 'node:fs'
import { isRecord } from './json.helper.ts'

interface PieceEntry {
  piece: string
  group: string
  look: string
  themes: readonly string[]
}

const CATALOG_URL = new URL('./schemas/fx-piece-catalog.v1.json', import.meta.url)
const GROUP_LABELS: Readonly<Record<string, string>> = {
  ground: 'On the floor',
  body: 'Around the body',
  overhead: 'Above the head',
  sky: 'From the sky',
  screen: 'Across the screen',
  sprite: 'Moves or places the chosen sprite',
}
const INDENT = '   '

const isStringList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string')

const toEntry = (value: unknown): PieceEntry => {
  if (
    !isRecord(value) ||
    typeof value.piece !== 'string' ||
    typeof value.group !== 'string' ||
    typeof value.look !== 'string' ||
    !isStringList(value.themes) ||
    !(value.group in GROUP_LABELS)
  )
    throw new Error('Invalid effect piece catalog entry.')
  return { piece: value.piece, group: value.group, look: value.look, themes: value.themes }
}

const formatPieceGuide = (raw: unknown): string => {
  if (!isRecord(raw) || !isStringList(raw.themes) || !Array.isArray(raw.pieces))
    throw new Error('Invalid effect piece catalog.')
  const entries = raw.pieces.map(toEntry)
  const lines = [`${INDENT}Theme words: ${raw.themes.join(', ')}.`]
  for (const [group, label] of Object.entries(GROUP_LABELS)) {
    const members = entries.filter((entry) => entry.group === group)
    if (members.length === 0) continue
    lines.push(`${INDENT}${label}:`)
    for (const entry of members)
      lines.push(`${INDENT}- ${entry.piece}: ${entry.look} [${entry.themes.join(', ')}]`)
  }
  return lines.join('\n')
}

const loadPieceGuide = (url: URL = CATALOG_URL): string =>
  formatPieceGuide(JSON.parse(readFileSync(url, 'utf8')))

export { formatPieceGuide, loadPieceGuide }
