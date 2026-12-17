import type Phaser from 'phaser'
import type { MapObject, MapZoneSpec } from '@/engine/types.ts'
import { effectiveSeasonAt } from '@/shared/lobby/seasons.catalog.ts'
import type { LobbyEnvironment } from '@/shared/lobby/theme.dto.ts'
import { hexToNumber } from './lobby-art.helper.ts'
import { sortDepth } from './lobby-layout.helper.ts'

const AUTUMN_CANOPY_TONES = [0xffeeb7, 0xe8bf8a, 0xecfad1, 0xf2c0a0, 0xffdd9e] as const

const canopyAsset = (object: MapObject, environment?: LobbyEnvironment): string => {
  if (object.imageUrl) return object.asset
  const season = effectiveSeasonAt(
    object.x + object.w / 2,
    object.y + object.h - 0.5,
    environment?.seasonMap,
    environment?.seasonOverride,
  )
  if (season === 'winter') {
    const mapped = environment?.treeMap?.[object.asset]
    if (mapped) return mapped
  }
  if (object.asset !== 'tree' && object.asset !== 'cherry-tree') return object.asset
  if (season === 'winter') return 'tree-winter'
  if (season === 'autumn' && (object.x + object.y) % 4 !== 0) return 'tree-autumn'
  return season === 'spring' ? object.asset : 'tree'
}

const applyCanopyTint = (
  sprite: Phaser.GameObjects.Sprite,
  object: MapObject,
  canopy: string,
  environment?: LobbyEnvironment,
): void => {
  const customTint = environment?.objectTints?.[object.asset]
  if (customTint) {
    sprite.setTint(hexToNumber(customTint))
    return
  }
  if (canopy === 'tree-autumn') {
    const tone = AUTUMN_CANOPY_TONES[(object.x + object.y * 3) % AUTUMN_CANOPY_TONES.length]
    sprite.setTint(tone)
    sprite.setFlipX(object.x % 2 === 1)
  }
}

const fitOfficeArt = (sprite: Phaser.GameObjects.Sprite, object: MapObject, tile: number) => {
  if (object.asset === 'rug' && object.id?.startsWith('rug-')) {
    sprite.setDisplaySize((object.w - 0.12) * tile, (object.h - 0.14) * tile)
    sprite.y -= tile * 0.07
  }
  if (object.id?.startsWith('window-box-')) {
    sprite.setScale(sprite.scaleX * 0.87).setFlipX(object.x % 2 === 1)
    sprite.y -= tile * 0.05
  }
  if (object.asset.startsWith('desk-') && object.interaction?.kind === 'seat') {
    sprite.scaleY *= 0.86
    sprite.x -= tile * 0.09
  }
  if (object.asset === 'chair' && object.id?.includes('-chair-')) {
    sprite.setScale(sprite.scaleX * 0.9)
    sprite.y -= tile * 0.12
  }
}

const plaques = new Map([
  ['Product team', { x: 12, y: 2.87, label: 'Product' }],
  ['CX team', { x: 36, y: 2.87, label: 'CX' }],
  ['Meeting room', { x: 24.08, y: 8.24, label: 'Meeting' }],
  ['Pantry', { x: 26.14, y: 8.24, label: 'Pantry' }],
])

const roomPlaque = (scene: Phaser.Scene, zone: MapZoneSpec, tile: number) => {
  const plate = plaques.get(zone.label)
  if (!plate) return null
  const text = scene.add
    .text(0, 0, plate.label, {
      fontFamily: 'system-ui, sans-serif',
      fontSize: '22px',
      fontStyle: 'bold',
      color: '#513523',
    })
    .setOrigin(0.5)
  const width = text.width + 26
  const backing = scene.add.graphics()
  backing.fillStyle(0x714527, 0.96).fillRoundedRect(-width / 2, -20, width, 43, 6)
  backing.fillStyle(0xe9c98c).fillRoundedRect(-width / 2 + 3, -17, width - 6, 34, 5)
  backing.lineStyle(2, 0xffe7b8).strokeRoundedRect(-width / 2 + 5, -15, width - 10, 30, 4)
  return scene.add
    .container(tile * plate.x, tile * plate.y, [backing, text])
    .setScale(tile / 94)
    .setDepth(sortDepth(Math.ceil(plate.y) + 0.1))
}

export { applyCanopyTint, canopyAsset, fitOfficeArt, roomPlaque }
