import type Phaser from 'phaser'
import type { FarmAssetKey } from '@/plugins/games/qq-farm/assets.manifest.ts'
import { formatDurationShort } from '@/plugins/games/qq-farm/model/format.helper.ts'
import { isDogActive, isDogOwned } from '@/plugins/games/qq-farm/model/guard-dog.helper.ts'
import type { PlayerFarm } from '@/plugins/games/qq-farm/model/types.ts'

const dogLabel = (farm: PlayerFarm, own: boolean, now: number): string => {
  if (!isDogOwned(farm.dog)) return own ? 'Adopt Guard Dog' : 'No Guard Dog'
  const breed = farm.dog.breed === 'spotted' ? 'Spotted Dog (50%)' : 'Shiba (40%)'
  if (isDogActive(farm.dog, now))
    return `${breed} · ${formatDurationShort(farm.dog.fedUntil - now)}`
  return own ? 'Hungry! Click to Feed' : `${breed} Sleeping`
}

const renderGuardDog = (
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Container,
  farm: PlayerFarm,
  own: boolean,
  now: number,
  texture: (key: FarmAssetKey) => string,
  click: () => void,
): void => {
  const active = isDogActive(farm.dog, now)
  const sprites = {
    none: 'dog-kennel',
    shiba: active ? 'dog-awake' : 'dog-sleeping',
    spotted: active ? 'dog-spotted-awake' : 'dog-spotted-sleeping',
  } as const
  const sprite = scene.add
    .image(-278, -126, texture(sprites[farm.dog.breed]))
    .setDisplaySize(108, 108)
    .setInteractive({ useHandCursor: true })
  sprite.on('pointerup', click)
  const label = scene.add
    .text(-278, -70, dogLabel(farm, own, now), {
      fontFamily: 'Trebuchet MS, sans-serif',
      fontSize: '11px',
      color: '#fefce8',
      backgroundColor: active ? '#15803ddd' : '#57402bdd',
      padding: { x: 7, y: 3 },
    })
    .setOrigin(0.5)
    .setResolution(2)
  layer.add([sprite, label])
}

export { dogLabel, renderGuardDog }
