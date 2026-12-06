import { defineSkin } from '@/kernel/sdk.ts'
import avatarNightUrl from '@/plugins/skins/dev-night/assets/avatar-night.png?url'
import floorUrl from '@/plugins/skins/dev-night/assets/floor.svg?url'
import portal1Url from '@/plugins/skins/dev-night/assets/portal-1.svg?url'
import portal2Url from '@/plugins/skins/dev-night/assets/portal-2.svg?url'
import portal3Url from '@/plugins/skins/dev-night/assets/portal-3.svg?url'
import wallUrl from '@/plugins/skins/dev-night/assets/wall.svg?url'

const devNightSkin = defineSkin({
  kind: 'skin',
  id: 'dev-night',
  name: 'Starlight Night',
  tokens: {
    '--surface': '#090d16',
    '--surface-muted': '#1e1b4b',
    '--text': '#e0f2fe',
    '--accent': '#a855f7',
  },
  lobby: {
    tileSize: 32,
    manifest: {
      assets: {
        floor: { kind: 'svg', url: floorUrl, width: 32, height: 32 },
        wall: { kind: 'svg', url: wallUrl, width: 32, height: 32 },
        'portal-1': { kind: 'svg', url: portal1Url, width: 32, height: 32 },
        'portal-2': { kind: 'svg', url: portal2Url, width: 32, height: 32 },
        'portal-3': { kind: 'svg', url: portal3Url, width: 32, height: 32 },
        'avatar-default': { kind: 'image', url: avatarNightUrl, filter: 'pixel' },
      },
      animations: {
        'portal-pulse': {
          frames: [{ asset: 'portal-1' }, { asset: 'portal-2' }, { asset: 'portal-3' }],
          frameRate: 5,
        },
      },
    },
    floor: { asset: 'floor' },
    wall: { asset: 'wall' },
    portal: { animation: 'portal-pulse' },
    background: '#090d16',
    nameTag: { color: '#e0f2fe', background: '#1e1b4b' },
  },
})

export default devNightSkin
