import type Phaser from 'phaser'
import type { FarmAssetKey } from '@/plugins/games/qq-farm/assets.manifest.ts'
import { farmCountdown, farmText, type FarmLocale } from '../model/locale.helper.ts'
import { GUARD_DOG_CATALOG } from '../model/constants.ts'
import {
  guardDogAsset,
  isDogActive,
  isDogOwned,
} from '@/plugins/games/qq-farm/model/guard-dog.helper.ts'
import type { PlayerFarm } from '@/plugins/games/qq-farm/model/types.ts'

const dogLabel = (
  farm: PlayerFarm,
  own: boolean,
  now: number,
  locale: FarmLocale = 'en',
): string => {
  if (!isDogOwned(farm.dog) || farm.dog.breed === 'none')
    return farmText(locale, own ? 'adopt' : 'sleeping')
  const breed =
    farmText(locale, farm.dog.breed) +
    ' · ' +
    farmText(locale, 'catchRate', { n: GUARD_DOG_CATALOG[farm.dog.breed].catchChancePercent })
  if (isDogActive(farm.dog, now))
    return `${breed} · ${farmCountdown(locale, farm.dog.fedUntil - now)}`
  return own ? farmText(locale, 'feed') : `${breed} · ${farmText(locale, 'sleeping')}`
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
  const sprite = scene.add
    .image(-278, -126, texture(guardDogAsset(farm.dog, now)))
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
