import bldgHotelUrl from '@/plugins/games/hk-tycoon/assets/bldg-hotel.webp?url'
import bldgHouseUrl from '@/plugins/games/hk-tycoon/assets/bldg-house.webp?url'
import bldgMtrUrl from '@/plugins/games/hk-tycoon/assets/bldg-mtr.webp?url'
import bldgT3hqUrl from '@/plugins/games/hk-tycoon/assets/bldg-t3hq.webp?url'
import centerpieceUrl from '@/plugins/games/hk-tycoon/assets/centerpiece.webp?url'
import tokenMilkteaUrl from '@/plugins/games/hk-tycoon/assets/token-milktea.webp?url'
import tokenMinibusUrl from '@/plugins/games/hk-tycoon/assets/token-minibus.webp?url'
import tokenT3botUrl from '@/plugins/games/hk-tycoon/assets/token-t3bot.webp?url'
import tokenTaxiUrl from '@/plugins/games/hk-tycoon/assets/token-taxi.webp?url'
import tokenTomatoUrl from '@/plugins/games/hk-tycoon/assets/token-tomato.webp?url'
import tokenTramUrl from '@/plugins/games/hk-tycoon/assets/token-tram.webp?url'
import type { PieceId } from './model/game.dto.ts'

const HK_TYCOON_ASSETS = {
  centerpiece: centerpieceUrl,
  house: bldgHouseUrl,
  hotel: bldgHotelUrl,
  mtr: bldgMtrUrl,
  t3hq: bldgT3hqUrl,
} as const

const PIECE_ASSET_URLS: Readonly<Record<Exclude<PieceId, 'avatar'>, string>> = {
  taxi: tokenTaxiUrl,
  tram: tokenTramUrl,
  minibus: tokenMinibusUrl,
  milktea: tokenMilkteaUrl,
  t3bot: tokenT3botUrl,
  tomato: tokenTomatoUrl,
}

export { HK_TYCOON_ASSETS, PIECE_ASSET_URLS }
