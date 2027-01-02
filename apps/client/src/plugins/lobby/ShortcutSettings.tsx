import type { useShortcuts } from './shortcut.hook.ts'
import type { useEasterEgg } from './easter-egg.hook.ts'

const ShortcutSettings = ({
  menu,
  easterEgg,
}: {
  menu: ReturnType<typeof useShortcuts>
  easterEgg: ReturnType<typeof useEasterEgg>
}) => (
  <>
    <label className="flex cursor-pointer items-center gap-3">
      <input
        type="checkbox"
        checked={menu.wheel}
        className="gather-checkbox size-5 accent-teal-300"
        onChange={(event) => menu.changeWheel(event.currentTarget.checked)}
      />
      Wheel selection
    </label>
    <label className="flex cursor-pointer items-center gap-3">
      <input
        type="checkbox"
        checked={easterEgg.enabled}
        className="gather-checkbox size-5 accent-teal-300"
        onChange={(event) => easterEgg.changeEnabled(event.currentTarget.checked)}
      />
      Stripe easter egg
    </label>
    {(menu.temporary || easterEgg.temporary) && (
      <span role="status">Could not save. This session only.</span>
    )}
  </>
)

export { ShortcutSettings }
