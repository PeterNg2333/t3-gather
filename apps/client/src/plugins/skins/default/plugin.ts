import { defineSkin } from '@/kernel/sdk.ts'
import avatarDefaultUrl from '@/plugins/skins/default/assets/avatar-default.png?url'
import floorAltUrl from '@/plugins/skins/default/assets/floor-alt.svg?url'
import floorUrl from '@/plugins/skins/default/assets/floor.svg?url'
import portalSheetUrl from '@/plugins/skins/default/assets/portal-sheet.png?url'
import wallUrl from '@/plugins/skins/default/assets/wall.svg?url'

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
    manifest: {
      assets: {
        floor: { kind: 'svg', url: floorUrl, width: 32, height: 32 },
        'floor-alt': { kind: 'svg', url: floorAltUrl, width: 32, height: 32 },
        wall: { kind: 'svg', url: wallUrl, width: 32, height: 32 },
        portal: {
          kind: 'spritesheet',
          url: portalSheetUrl,
          frameWidth: 64,
          frameHeight: 64,
          frameCount: 4,
          filter: 'pixel',
        },
        'avatar-default': { kind: 'image', url: avatarDefaultUrl, filter: 'pixel' },
      },
      animations: {
        'portal-spin': { frames: { asset: 'portal', start: 0, end: 3 }, frameRate: 8 },
      },
    },
    floor: [{ asset: 'floor' }, { asset: 'floor-alt' }],
    wall: { asset: 'wall' },
    portal: { animation: 'portal-spin' },
    background: '#1e293b',
    nameTag: { color: '#f8fafc', background: '#1e293b' },
  },
})

export default defaultSkin
