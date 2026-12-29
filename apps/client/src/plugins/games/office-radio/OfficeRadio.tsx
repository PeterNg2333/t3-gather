import { useOfficeRadio } from './radio.hook.ts'
import type { OfficeRadioRuntime } from './radio.sync.ts'
import { RadioRemoteView } from './RadioRemoteView.tsx'
import { RadioTvView } from './RadioTvView.tsx'
import './office-radio.css'

const OfficeRadio = (runtime: OfficeRadioRuntime) => {
  const radio = useOfficeRadio(runtime)

  if (radio.tvMode) {
    return <RadioTvView radio={radio} onExitLobby={runtime.actions.exit} />
  }
  return <RadioRemoteView radio={radio} onExitLobby={runtime.actions.exit} />
}

export default OfficeRadio
