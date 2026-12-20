import assistOneUrl from '@/plugins/games/billiards/assets/assist-1.png?url'
import assistTwoUrl from '@/plugins/games/billiards/assets/assist-2.png?url'
import assistThreeUrl from '@/plugins/games/billiards/assets/assist-3.png?url'
import assistOffUrl from '@/plugins/games/billiards/assets/assist-off.png?url'
import ballShadowUrl from '@/plugins/games/billiards/assets/ball-shadow.png?url'
import cueShadowUrl from '@/plugins/games/billiards/assets/cue-shadow.png?url'
import cueUrl from '@/plugins/games/billiards/assets/cue.png?url'
import spinPickerUrl from '@/plugins/games/billiards/assets/spin-picker.png?url'
import tableUrl from '@/plugins/games/billiards/assets/table.webp?url'

const BILLIARDS_ART = {
  table: tableUrl,
  cue: cueUrl,
  cueShadow: cueShadowUrl,
  ballShadow: ballShadowUrl,
} as const

const ASSIST_ICONS = [assistOffUrl, assistOneUrl, assistTwoUrl, assistThreeUrl] as const

const SPIN_PICKER_URL = spinPickerUrl

const ART_SIZE = {
  cueWidth: 1400,
  cueHeight: 28,
  shadowScale: 1.35,
  spinFace: 0.94,
} as const

export { ART_SIZE, ASSIST_ICONS, BILLIARDS_ART, SPIN_PICKER_URL }
