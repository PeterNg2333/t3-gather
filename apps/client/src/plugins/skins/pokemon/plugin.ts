import { defineSkin } from '@/kernel/sdk.ts'
import floorUrl from '@/plugins/skins/pokemon/assets/floor.svg?url'
import pikachuUrl from '@/plugins/skins/pokemon/assets/pikachu.svg?url'
import portalUrl from '@/plugins/skins/pokemon/assets/pokeball.svg?url'

const pokemonSkin = defineSkin({
  kind: 'skin',
  id: 'pokemon',
  name: 'Pokémon',
  tokens: {
    '--surface': '#172e31',
    '--surface-muted': '#25494b',
    '--text': '#fff9dd',
    '--accent': '#ffcf40',
  },
  lobby: {
    tileSize: 32,
    manifest: {
      assets: {
        floor: { kind: 'svg', url: floorUrl, width: 32, height: 32, filter: 'pixel' },
        pokeball: { kind: 'svg', url: portalUrl, width: 64, height: 64, filter: 'pixel' },
        pikachu: {
          kind: 'spritesheet',
          url: pikachuUrl,
          frameWidth: 32,
          frameHeight: 48,
          frameCount: 12,
          filter: 'pixel',
        },
      },
    },
    floor: { asset: 'floor' },
    wall: { asset: 'floor' },
    portal: { asset: 'pokeball' },
    portals: { 'qq-farm': { asset: 'pokeball' } },
    avatars: { default: { asset: 'pikachu' }, 'avatar-1': { asset: 'pikachu' } },
    background: '#172e31',
    nameTag: { color: '#fff9dd', background: '#172e31' },
    zoom: 1.5,
  },
})

export default pokemonSkin
