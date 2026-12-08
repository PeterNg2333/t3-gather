import { useSyncExternalStore } from 'react'
import type { FxPrefs } from './fx-prefs.service.ts'

const EffectsSettingsPanel = ({ prefs }: { prefs: FxPrefs }) => {
  const state = useSyncExternalStore(prefs.subscribe, prefs.get)
  return (
    <section className="space-y-4 p-4">
      <p>
        Type /ai and a short description in the chat box. Your own T3 Code designs the effect, and
        everyone in the lobby sees it. You can cast one effect every 60 seconds, up to 20 a day.
      </p>
      <label className="flex items-center justify-between gap-3">
        Reduce flashing and shaking
        <input
          type="checkbox"
          checked={state.reduceFlashing}
          onChange={(event) => prefs.set({ reduceFlashing: event.currentTarget.checked })}
        />
      </label>
      <label className="flex items-center justify-between gap-3">
        Hide effects from others
        <input
          type="checkbox"
          checked={state.muted}
          onChange={(event) => prefs.set({ muted: event.currentTarget.checked })}
        />
      </label>
      <p className="text-sm opacity-70">
        These choices stay on this device. Your own effects always play for you.
      </p>
    </section>
  )
}

export { EffectsSettingsPanel }
