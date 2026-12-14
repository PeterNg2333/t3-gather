import { defineSkin } from '@/kernel/sdk.ts'
import {
  officeAppearanceAssets,
  officeAvatars,
  officeChunks,
  officeFloors,
  officeManifest,
  officeObjects,
} from './art.manifest.ts'
import { officeAppearance } from './appearance.catalog.ts'
import { terraces } from './terraces.catalog.ts'
import { STAGE } from '@/shared/lobby/arena/arena.helper.ts'
import type { LobbyFloorChunk } from '@/shared/lobby/theme.dto.ts'

const campusFloor = (chunk: LobbyFloorChunk): LobbyFloorChunk => {
  if (!('asset' in chunk.asset) || chunk.asset.asset !== 'chunk-arena') return chunk
  const { x, y, w, h } = STAGE
  return {
    ...chunk,
    clip: [
      {
        x: x - chunk.x,
        y: y - chunk.y,
        w,
        h,
        source: { x: 7.2, y: 4.1, w: 3.6, h: 3.1 },
      },
    ],
  }
}

const defaultSkin = defineSkin({
  kind: 'skin',
  id: 'default',
  name: 'Sunlit 777 Campus',
  tokens: {
    '--surface': '#2d241e',
    '--surface-muted': '#42352c',
    '--text': '#fdf8f0',
    '--accent': '#f59e0b',
  },
  lobby: {
    tileSize: 32,
    manifest: officeManifest,
    floor: { asset: 'tile-meadow' },
    floors: { ...officeFloors, 'floor-deck': { asset: 'floor-hall-hd' } },
    chunks: [...terraces, ...officeChunks.map(campusFloor)],
    wall: { asset: 'tile-meadow' },
    wallFace: { asset: 'tile-meadow' },
    wallHeight: 0,
    portal: { animation: 'portal-spin' },
    portals: {
      'qq-farm': { animation: 'portal-spin' },
      'scene-artwork': { animation: 'portal-art-spin' },
      'personal-base': { asset: 'portal-base' },
    },
    objects: officeObjects,
    avatars: officeAvatars,
    appearancePackages: { [officeAppearance.packageId]: officeAppearance },
    appearanceAssets: officeAppearanceAssets,
    projectiles: {
      fire: {
        asset: { animation: 'projectile-fire' },
        impact: { animation: 'impact-fire' },
        color: '#ff9c38',
      },
      water: {
        asset: { animation: 'projectile-water' },
        impact: { animation: 'impact-water' },
        color: '#38bdf8',
      },
      snow: {
        asset: { animation: 'projectile-snow' },
        impact: { animation: 'impact-snow' },
        color: '#dff7ff',
      },
    },
    zoom: 1.5,
    background: '#7ea84f',
    nameTag: { color: '#fffdf7', background: '#3a2d24' },
  },
})

export default defaultSkin
