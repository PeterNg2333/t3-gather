import { mountPhaser } from '@/engine/kit.ts'
import type { GameModule, GameRuntimeContext } from '@/kernel/sdk.ts'
import { FarmScene } from '@/plugins/games/qq-farm/scene/FarmScene.ts'
import type { FarmChannel } from '@/plugins/games/qq-farm/channel.types.ts'

const farmModule: GameModule<FarmChannel> = {
  mount: mountPhaser<GameRuntimeContext<FarmChannel>>({
    label: 'QQ Farm game. Arrow keys move between plots, Enter interacts with the selected plot.',
    background: '#7ab855',
    scenes: (runtime) => [new FarmScene(runtime)],
  }),
}

export { farmModule }
export default farmModule
