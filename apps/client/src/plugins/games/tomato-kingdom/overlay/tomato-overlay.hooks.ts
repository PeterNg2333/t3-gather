import { useEffect, useState } from 'react'
import type { GameOverlayProps } from '@/kernel/sdk.ts'
import type { TomatoChannel, TomatoUiState } from '@/plugins/games/tomato-kingdom/channel.types.ts'
import { createInitialTomatoState } from '@/plugins/games/tomato-kingdom/tomato-session.service.ts'

const useTomatoOverlayState = (
  runtime: GameOverlayProps<TomatoChannel>['runtime'],
): TomatoUiState => {
  const [state, setState] = useState<TomatoUiState>(createInitialTomatoState)

  useEffect(() => {
    const off = runtime.channel.on('tomato:state', (next) => setState(next))
    runtime.channel.emit('tomato:request-sync', {})
    return off
  }, [runtime])

  return state
}

export { useTomatoOverlayState }
