import type { GameRuntimeContext } from '@/kernel/sdk.ts'
import { useBase } from './base.hooks.ts'
import { BaseRoom } from './BaseRoom.tsx'
import { BaseDialogs, BaseToolbar } from './BaseControls.tsx'
import './personal-base.css'

const PersonalBase = (runtime: GameRuntimeContext) => {
  const model = useBase(runtime)
  const { base, own, owner, panel, setPanel, error, assetState } = model
  return (
    <section
      className="personal-base"
      data-background={base?.background ?? 'meadow'}
      aria-label="Personal base"
    >
      <header className="base-header">
        <button type="button" onClick={runtime.actions.exit} aria-label="Leave base">
          ← Lobby
        </button>
        <strong>{own ? 'My Base' : `${owner}'s Base`}</strong>
        <span title="A separate decorating budget" aria-label="Decorating balance">
          🪙 {base?.coins ?? '…'}
        </span>
        <button
          type="button"
          onClick={() => setPanel(panel === 'friends' ? null : 'friends')}
          aria-label="Visit a base"
        >
          👥
        </button>
      </header>
      <BaseRoom model={model} />
      <BaseToolbar model={model} />
      {(error || assetState.error) && (
        <p className="base-error" role="alert">
          {error || assetState.error}
        </p>
      )}
      {!base && !error && (
        <p role="status" className="base-loading">
          Opening your room…
        </p>
      )}
      <BaseDialogs model={model} />
    </section>
  )
}

export default PersonalBase
