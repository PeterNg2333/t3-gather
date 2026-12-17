import type { LobbyObject } from '@/shared/lobby/layout.dto.ts'
import { CHUNK_SIZE } from '@/shared/lobby/seasons.catalog.ts'

const TERRAIN = {
  lawn: '.',
  meadow: 'g',
  trail: '+',
  sea: '~',
  pier: '=',
  fence: '-',
  rock: 'o',
  bamboo: 'i',
  ridge: '^',
} as const

const BANDS = [
  [
    '........ ........ ........ ........ ........ ........ ~~~~~~~~ ~~~~~~~~',
    '.ggg.... ........ ........ ........ ........ ......g. .~~^~~~~ ~~~~~~~~',
    '...+.... ........ ........ ........ ........ ......g. .~^^^~~~ ~~~~~~~~',
    '.gg+.... ........ ........ ........ ........ ......gg .^^^^^^^ ~~~~~~~~',
    '.g++.... ........ ........ ........ ........ ......gg .^^^^^^^ ~~~~~~~~',
    '.g++.... ........ ........ ........ ........ ......gg ^^^^^^^^ ^^^~~~~~',
    '...+.... ........ ........ ........ ........ ......g^ ^^^^^^^^ ^^^~~~~~',
    '.gg+.... ........ ........ ........ ........ ......g^ ^^^^^^^^ ^^^~~~~~',
  ],
  [
    '.g++.... ........ ........ ........ ........ ......g^ ^^^^^^^^ ^^^~~~~~',
    '.g++.... ........ ........ ........ ........ ......g^ ^^^^^^^^ ^^^~~~~~',
    '...+.... ........ ........ ........ ........ ......gg gog--... ..o~~~~~',
    '.gg+.... ........ ........ ........ ........ ......g. giggg+++ ..~~~~~~',
    '.g++.... ........ ........ ........ ........ .......g igigg+.. o.~~~~~~',
    '.++g.... ........ ........ ........ ........ ........ ..g++++. ..~~~~~~',
    'g+g..... ......gg ggggg... ...ggogg ....gggg gggggggg .--+gg+g o..~~~~~',
    'g++..... ......gg ogggg... ...ggggg ....gggg ggggggi. ..++g.+- -...~~~~',
  ],
  [
    'gg+..... ......gg ggggg... ...ggggg ....ggg. ..ggggg. ..+ii.+. ....~~~~',
    'gg+..... ......gg ggggg... ...ggggg ....ggg. ..ggggg. .++gi++o ...~~~~~',
    'g....... ........ ........ ........ ........ .......+ ++++g+gg ..~===~~',
    'g....... ........ ........ ........ ........ .......+ +.g+++gg ======~~',
    'gg----gg +gg---g+ gg...... ....ggg+ +...ggg. .gggggg. +...g+++ ======~~',
    'gggggggg ++++++++ gg...... ....ggg+ +...ggg. .gggggg. +....ggg .~~===~~',
    'gggggggg ++ggggg+ ggggg... ...gggg+ +...ggg. .gggggg. ++..i.gg .~~~~~~~',
    'gggggggg +gggggg+ gggggg.. ..ggg+++ +...ggg. ....gggg .+...i.. ..~~~~~~',
  ],
  [
    'ggggg+++ +gggggg+ gggggg.. ++++++gg +...ggg. .++.gggg g+--..-- ..~~~~~~',
    'gggg++g+ +gggggg+ ........ ......g. +...gggg +++++++g g+g....i .g.~~~~~',
    'gggg+ggg ++ggggg+ ........ ........ +...gggg ++g---++ ++++.gg. og.~~~~~',
    'gggg+ggg g+gggg++ ........ ........ +...gggg g++gggg. g+.++++g ggg.~~~~',
    'gggggggg g+gggg++ ........ ........ +...+ggg gg+gggg. g+....++ ggg.~~~~',
    'gggggggg g+ggggg+ ........ ........ +...+ggg gg+goggg ++.---.+ .g.~~~~~',
    'ggggg+++ ++ggggg+ ........ ........ +...++++ +++ggggg +g..o.o+ ...~~~~~',
    'ggggg+g+ ggggggg+ ........ ........ +...gggg +gggggg+ +gggg+++ ..~~~~~~',
  ],
  [
    'ggggg+g+ ggggggg+ ........ ........ +...gggg ++ggggg+ ggggg+.. i~~~~~~~',
    'ggggggg+ +gggggg+ ........ ........ +...gg-- g+ggggg+ .gg+++.. ~~~~~~~~',
    'ggg----g +g---gg+ gggggggg gggggg++ +...gggg g+++++++ ..g+ggi. ~~~~~~~~',
    '.ggi.... +.g....+ .----ggg g---.o+. ......gg gggg..+. ...+gig. ~~~~~~~~',
    '.gigig++ +++g...+ +++++++g g..++++. ~~~~.o.. gogggg++ ++++...~ ~~~~~~~~',
    '.ggg.g+. .g++++++ ..ii..++ ++++g..~ ~~~~~... .gggggg. .+.o..~~ ~~~~~~~~',
    '.o...++. .gggg... ..--i.g+ g.....~~ ~~~~~~.. ..gg---- .+g..~~~ ~~~~~~~~',
    '.....+.. .ogg.~~~ ......o+ +...~~~~ ~~~~~~.. ....ggg. .+.~~~~~ ~~~~~~~~',
  ],
  [
    '~~~..... ....~~~~ ~~~~..gg +.~~~~~~ ~~~~~~~~ .....g.. ..~~~~~~ ~~~~~~~~',
    '~~~~~~.. ...~~~~~ ~~~~~~.. .~~~~~~~ ~~~~~~~~ ~...gg.. ~~~~~~~~ ~~~~~~~~',
    '~~~~~~~. ..~~~~~~ ~~~~~~~~ ~~~~~~~~ ~~~~~~~~ ~~~..... ~~~~~~~~ ~~~~~~~~',
    '~~~~~~~~ ~~~~~~~~ ~~~~~~~~ ~~~~~~~~ ~~~~~~~~ ~~~~~~.. ~~~~~~~~ ~~~~~~~~',
    '~~~~~~~~ ~~~~~~~~ ~~~~~~~~ ~~~~~~~~ ~~~~~~~~ ~~~~~~~~ ~~~~~~~~ ~~~~~~~~',
    '~~~~~~~~ ~~~~~~~~ ~~~~~~~~ ~~~~~~~~ ~~~~~~~~ ~~~~~~~~ ~~~~~~~~ ~~~~~~~~',
    '~~~~~~~~ ~~~~~~~~ ~~~~~~~~ ~~~~~~~~ ~~~~~~~~ ~~~~~~~~ ~~~~~~~~ ~~~~~~~~',
    '~~~~~~~~ ~~~~~~~~ ~~~~~~~~ ~~~~~~~~ ~~~~~~~~ ~~~~~~~~ ~~~~~~~~ ~~~~~~~~',
  ],
] as const

const ROWS = BANDS.flat().map((row) => row.replaceAll(' ', ''))
const LANDSCAPE = { width: ROWS[0].length, height: ROWS.length }
const CHUNKS = BANDS.flatMap((band, row) =>
  band[0].split(' ').map((_, column) => ({
    x: column * CHUNK_SIZE,
    y: row * CHUNK_SIZE,
  })),
)

const terrainAt = (x: number, y: number): string => ROWS[y]?.[x] ?? TERRAIN.lawn

const isNearshoreSea = (col: number, row: number): boolean => {
  if (col < 1 || col >= LANDSCAPE.width - 1 || row < 1 || row >= LANDSCAPE.height - 1) return false
  if (terrainAt(col, row) !== TERRAIN.sea) return false
  const wobble = Math.sin(col * 0.7 + row * 0.5) * 0.65
  const reach = 2.6 + wobble
  for (let dy = -3; dy <= 3; dy += 1) {
    for (let dx = -3; dx <= 3; dx += 1) {
      if (Math.hypot(dx, dy) > reach) continue
      const neighbor = terrainAt(col + dx, row + dy)
      if (neighbor !== TERRAIN.sea && neighbor !== TERRAIN.ridge) return true
    }
  }
  return false
}

const paintLandscape = (cells: string[][], frozenWater = false) => {
  const plants: LobbyObject[] = []
  for (const { x, y } of CHUNKS) {
    for (let row = y; row < y + CHUNK_SIZE; row++) {
      for (let col = x; col < x + CHUNK_SIZE; col++) {
        const cell = terrainAt(col, row)
        if (cell === TERRAIN.rock || cells[row][col] === '#') continue
        if (cell === TERRAIN.lawn) {
          cells[row][col] = 'a'
          continue
        }
        if (cell === TERRAIN.bamboo) {
          plants.push({
            id: `bamboo-${col}-${row}`,
            asset: 'bamboo',
            x: col,
            y: row,
            w: 1,
            h: 1,
            layer: 'world',
          })
          continue
        }
        if (frozenWater && isNearshoreSea(col, row)) {
          cells[row][col] = 'i'
          continue
        }
        cells[row][col] = [TERRAIN.meadow, TERRAIN.trail, TERRAIN.pier].some(
          (tile) => tile === cell,
        )
          ? cell
          : '#'
      }
    }
  }
  return plants
}

export { CHUNK_SIZE, CHUNKS, LANDSCAPE, TERRAIN, isNearshoreSea, terrainAt, paintLandscape }
