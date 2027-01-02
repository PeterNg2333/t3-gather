import { useRef, useSyncExternalStore } from 'react'
import { ChevronDown, ChessKnight, Footprints, SlidersHorizontal, Sparkles } from 'lucide-react'
import type { KernelContext, ProjectileKind } from '@/kernel/sdk.ts'
import type { SkillService } from '@/plugins/lobby/skill/skill.service.ts'
import type { SavedEffects } from '@/plugins/lobby/fx/saved-effects.service.ts'
import { SavedEffectsBar } from './SavedEffectsBar.tsx'
import type { LobbyService } from './lobby.service.ts'
import { SkillButton } from './SkillButton.tsx'
import { LobbyStage } from './LobbyStage.tsx'
import { LobbyBgm } from './LobbyBgm.tsx'
import { LobbyPortrait } from './LobbyPortrait.tsx'
import { ProjectileIcon, ProjectilePicker } from './ProjectilePicker.tsx'
import { TAB_CLASS } from './shortcut.constants.ts'
import { useShortcuts } from './shortcut.hook.ts'
import { useEasterEgg } from './easter-egg.hook.ts'
import { StripeEasterEgg } from './StripeEasterEgg.tsx'
import { ShortcutSettings } from './ShortcutSettings.tsx'

const BAR_CLASS =
  'pointer-events-auto relative z-10 grid h-[clamp(39px,7.2cqw,52px)] grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-stretch border-b border-[#8eabaa75] bg-linear-to-b from-[#0e1b23fa] to-[#0d1c24dc] px-[1.8%] text-sm font-semibold shadow-[0_4px_15px_#06101c47]'
const CNY_BAR_CLASS =
  'pointer-events-auto relative z-10 grid h-[clamp(39px,7.2cqw,52px)] grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-stretch border-b border-[#f5b82e80] bg-linear-to-b from-[#541019fa] to-[#32080fe8] px-[1.8%] text-sm font-semibold shadow-[0_4px_18px_#2103067a]'
const PANEL_CLASS =
  'gather-office-panel pointer-events-auto flex items-center gap-[clamp(8px,1.5cqw,12px)] rounded-2xl border border-[#95bcb6a1] bg-[#10212ef5] p-[clamp(12px,2cqw,18px)] text-sm shadow-2xl'
const LABEL_CLASS = 'hidden @min-[680px]:block'

interface LobbyControlProps {
  ctx: KernelContext
  lobby: LobbyService
  skills: SkillService
  saved: SavedEffects
}

const OfficeBar = ({
  ctx,
  lobby,
  menu,
  selected,
  canCast,
  inArena,
  down,
  art,
  isCny,
  hasFestival,
}: Pick<LobbyControlProps, 'ctx' | 'lobby'> & {
  menu: ReturnType<typeof useShortcuts>
  selected: ProjectileKind | null
  canCast: boolean
  inArena: boolean
  down: boolean
  art: Parameters<typeof ProjectileIcon>[0]
  isCny: boolean
  hasFestival: boolean
}) => {
  const mounted = useSyncExternalStore(lobby.subscribe, () => Boolean(lobby.get().motion?.mount))
  const { panel, close, toggle } = menu
  const picking = panel === 'shortcuts' || panel === 'preview'
  return (
    <section aria-label="Office controls" className={isCny ? CNY_BAR_CLASS : BAR_CLASS}>
      <LobbyPortrait
        ctx={ctx}
        open={() => {
          close(false)
          ctx.host.toggleSidebar('profile')
        }}
      />
      <div className="flex">
        <button
          type="button"
          className={TAB_CLASS}
          aria-label="Move"
          disabled={down}
          title="Move"
          aria-pressed={selected === null && !picking}
          onClick={() => {
            close(false)
            lobby.selectProjectile(null)
          }}
        >
          <Footprints size={21} />
          <span className={LABEL_CLASS}>Move</span>
        </button>
        <button
          type="button"
          className={TAB_CLASS}
          aria-label={mounted ? 'Dismount horse' : 'Ride horse'}
          title={mounted ? 'Dismount' : 'Ride'}
          disabled={inArena || !canCast}
          aria-pressed={mounted}
          onClick={() => {
            close(false)
            lobby.toggleMount()
          }}
        >
          <ChessKnight size={23} />
          <span className={LABEL_CLASS}>{mounted ? 'Dismount' : 'Ride'}</span>
        </button>
        <button
          type="button"
          className={TAB_CLASS}
          title="Shortcuts"
          aria-label="Shortcuts"
          disabled={down}
          aria-description={selected ?? 'Move'}
          aria-expanded={picking}
          aria-pressed={picking || selected !== null}
          onClick={() => toggle('shortcuts')}
        >
          <span className="w-6">
            <ProjectileIcon {...art} />
          </span>
          <span className={LABEL_CLASS}>Shortcuts</span>
          <ChevronDown size={14} className={picking ? 'rotate-180' : ''} />
        </button>
        <button
          type="button"
          className={TAB_CLASS}
          aria-label="Effect shortcuts"
          disabled={down}
          title="Effects"
          aria-pressed={panel === 'effects'}
          aria-expanded={panel === 'effects'}
          onClick={() => toggle('effects')}
        >
          <Sparkles size={21} />
          <span className={LABEL_CLASS}>Effects</span>
        </button>
        {isCny && hasFestival && (
          <button
            type="button"
            className={TAB_CLASS + ' text-[#ffe082]'}
            aria-label="新春抽獎與紅包"
            title="新春抽獎與紅包"
            onClick={() => {
              close(false)
              ctx.host.launchGame('lunar-festival', 'festival')
            }}
          >
            <span aria-hidden="true" className="text-lg leading-none">
              🧧
            </span>
            <span className="hidden whitespace-nowrap @min-[760px]:block">新春會場</span>
          </button>
        )}
      </div>
      <button
        type="button"
        aria-label="Shortcut settings"
        disabled={down}
        title="Shortcut settings"
        className={TAB_CLASS + ' justify-self-end'}
        aria-pressed={panel === 'settings'}
        aria-expanded={panel === 'settings'}
        onClick={() => toggle('settings')}
      >
        <SlidersHorizontal size={21} />
      </button>
    </section>
  )
}

const LobbyControls = ({ ctx, lobby, skills, saved }: LobbyControlProps) => {
  const stage = useRef<HTMLDivElement>(null)
  const selected = useSyncExternalStore(lobby.subscribe, () => lobby.get().projectile)
  const inArena = useSyncExternalStore(lobby.subscribe, () => lobby.get().arena.active)
  const down = useSyncExternalStore(lobby.subscribe, () => lobby.knockedOut)
  const canCast = useSyncExternalStore(lobby.subscribe, () =>
    Boolean(lobby.get().motion && !lobby.get().frozen),
  )
  const blocked = useSyncExternalStore(ctx.host.subscribe, () => lobby.inputBlocked)
  const skinId = useSyncExternalStore(ctx.host.subscribe, () => ctx.host.getState().skinId)
  const skins = ctx.host.getState().skins
  const controls = useRef<HTMLDivElement>(null)
  const menu = useShortcuts(lobby, stage, controls, selected, blocked || down)
  const easterEgg = useEasterEgg()
  const { panel, close } = menu
  const picking = panel === 'shortcuts' || panel === 'preview'
  const art = { kind: menu.chosen, theme: skins[skinId]?.lobby, fallback: skins.default?.lobby }
  const select = (kind: ProjectileKind) => {
    lobby.selectProjectile(kind)
    close(false)
    stage.current?.focus({ preventScroll: true })
  }
  return (
    <div ref={stage} tabIndex={-1} className="relative size-full @container outline-none">
      <LobbyStage ctx={ctx} lobby={lobby} inArena={inArena} />
      <div
        ref={controls}
        className="pointer-events-none absolute inset-0 z-10 text-white"
        onKeyDown={(event) => {
          if (event.key === ' ') event.stopPropagation()
        }}
      >
        <OfficeBar
          ctx={ctx}
          lobby={lobby}
          menu={menu}
          selected={selected}
          canCast={canCast}
          inArena={inArena}
          down={down}
          art={art}
          isCny={skinId === 'lunar-new-year'}
          hasFestival={Boolean(ctx.host.getState().games['lunar-festival'])}
        />
        <LobbyBgm ctx={ctx} lobby={lobby} inArena={inArena} />
        {easterEgg.enabled && (
          <StripeEasterEgg
            inArena={inArena}
            disable={() => {
              easterEgg.changeEnabled(false)
              stage.current?.focus({ preventScroll: true })
            }}
          />
        )}
        {panel && (
          <div className="absolute inset-0 grid place-items-center pt-[clamp(39px,7.2cqw,52px)] pb-[max(70px,calc(62px+env(safe-area-inset-bottom)))]">
            {panel !== 'preview' && (
              <div
                aria-hidden
                onClick={() => close()}
                className="pointer-events-auto absolute inset-0 bg-radial from-[#0a142332] to-[#07132566] backdrop-blur-[1.8px]"
              />
            )}
            <div className="relative">
              {picking && <ProjectilePicker {...art} step={menu.step} select={select} />}
              {panel === 'effects' && (
                <div className={PANEL_CLASS + ' pb-5'}>
                  <SkillButton
                    skills={skills}
                    cast={() => {
                      lobby.castSkill()
                      close()
                    }}
                    disabled={!canCast}
                  />
                  <SavedEffectsBar
                    saved={saved}
                    replay={(index) => {
                      lobby.replayEffect(index)
                      close()
                    }}
                    disabled={!canCast}
                  />
                </div>
              )}
              {panel === 'settings' && (
                <div className={PANEL_CLASS + ' flex-col'}>
                  <ShortcutSettings menu={menu} easterEgg={easterEgg} />
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export { LobbyControls }
