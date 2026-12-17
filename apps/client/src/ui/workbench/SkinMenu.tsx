import { Check, Palette } from 'lucide-react'
import { useHostState, useShell } from '@/ui/shell.hooks.ts'
import { DockMenu, DockMenuItem } from './DockMenu.tsx'

const SkinMenu = () => {
  const { host } = useShell().kernel
  const skins = Object.values(useHostState((state) => state.skins))
  const skinId = useHostState((state) => state.skinId)

  return (
    <DockMenu anchor="skins" label="Skin" icon={Palette}>
      {(menuId) =>
        skins.map((skin) => (
          <DockMenuItem
            key={skin.id}
            checked={skin.id === skinId}
            menuId={menuId}
            onSelect={() => host.setSkin(skin.id)}
          >
            <span
              aria-hidden
              className="size-6 rounded-full ring-2 ring-white/20"
              style={{
                background: `linear-gradient(135deg, ${skin.tokens['--surface']} 50%, ${skin.tokens['--accent']} 50%)`,
              }}
            />
            <span className="flex-1 font-medium">{skin.name}</span>
            {skin.availableUntil && (
              <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-white/75">
                Seasonal
              </span>
            )}
            {skin.id === skinId && <Check aria-hidden size={16} className="text-emerald-300" />}
          </DockMenuItem>
        ))
      }
    </DockMenu>
  )
}

export { SkinMenu }
