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

const defaultSkin = defineSkin({
  kind: 'skin',
  id: 'default',
  name: 'Studio Daylight',
  tokens: {
    '--surface': '#1e293b',
    '--surface-muted': '#334155',
    '--text': '#f8fafc',
    '--accent': '#38bdf8',
  },
  lobby: {
    tileSize: 32,
    manifest: officeManifest,
    floor: { asset: 'floor-hall-hd' },
    floors: officeFloors,
    chunks: officeChunks,
    wall: { asset: 'wall-top-hd' },
    wallFace: { asset: 'wall-face-hd' },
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
    background: '#2b241f',
    nameTag: { color: '#f8fafc', background: '#1e293b' },
  },
})

export default defaultSkin
