import { AVATAR_PRESETS } from '@/shared/lobby/avatar-presets.catalog.ts'
import {
  MODULAR_ACCESSORIES,
  MODULAR_BOTTOMS,
  MODULAR_FACES,
  MODULAR_HAIRS,
  MODULAR_TEMPLATES,
  MODULAR_TOPS,
  type ModularAvatarConfig,
  type ModularPartOption,
} from '@/shared/lobby/modular-avatar.catalog.ts'
import { encodeModularAvatar } from '@/shared/lobby/modular-avatar.helper.ts'
import type { LobbyTheme } from '@/shared/lobby/theme.dto.ts'
import { AvatarSprite } from './AvatarSprite.tsx'
import { StudioToneBar } from './StudioToneBar.tsx'
import type { StudioSnapshot, StudioTab } from './character-studio.helper.ts'
import { STUDIO_STYLE } from './character-studio.styles.ts'

const STUDIO_TABS: readonly { readonly id: StudioTab; readonly label: string }[] = [
  { id: 'hair', label: 'Hair' },
  { id: 'face', label: 'Face' },
  { id: 'body', label: 'Body' },
  { id: 'outfit', label: 'Outfit' },
  { id: 'accessories', label: 'Accessories' },
  { id: 'classic', label: 'Classic' },
] as const

interface CharacterStudioTabsProps {
  current: StudioSnapshot
  tab: StudioTab
  themes: readonly (LobbyTheme | undefined)[]
  disabled?: boolean
  onTabChange(tab: StudioTab): void
  onUpdateModular(patch: Partial<ModularAvatarConfig>): void
  onSelectTemplate(config: ModularAvatarConfig): void
  onSelectClassic(classicId: string): void
}

const PartGrid = ({
  label,
  options,
  selectedId,
  previewFor,
  themes,
  disabled,
  onSelect,
}: {
  label: string
  options: readonly ModularPartOption[]
  selectedId: number
  previewFor(id: number): string
  themes: readonly (LobbyTheme | undefined)[]
  disabled: boolean
  onSelect(id: number): void
}) => (
  <div role="radiogroup" aria-label={label} className="grid grid-cols-3 gap-2 sm:grid-cols-4">
    {options.map((option) => (
      <button
        key={option.id}
        type="button"
        role="radio"
        aria-checked={selectedId === option.id}
        aria-label={option.label}
        disabled={disabled}
        onClick={() => onSelect(option.id)}
        className={STUDIO_STYLE.optionCard}
      >
        <AvatarSprite
          presetId={previewFor(option.id)}
          themes={themes}
          className="h-12 w-8 shrink-0"
          fallbackLabel={option.label}
        />
        <span className="w-full truncate text-[11px] font-bold text-[#2a211b]">{option.label}</span>
      </button>
    ))}
  </div>
)

const ClassicGrid = ({
  current,
  themes,
  disabled,
  onSelectClassic,
}: {
  current: StudioSnapshot
  themes: readonly (LobbyTheme | undefined)[]
  disabled: boolean
  onSelectClassic(classicId: string): void
}) => (
  <div
    role="radiogroup"
    aria-label="Classic characters"
    className="grid grid-cols-2 gap-2 sm:grid-cols-4"
  >
    {AVATAR_PRESETS.map((preset) => (
      <button
        key={preset.id}
        type="button"
        role="radio"
        aria-checked={current.mode === 'classic' && current.classicId === preset.id}
        aria-label={preset.label}
        disabled={disabled}
        onClick={() => onSelectClassic(preset.id)}
        className={STUDIO_STYLE.optionCard}
      >
        <AvatarSprite
          presetId={preset.id}
          themes={themes}
          className="h-12 w-8 shrink-0"
          fallbackLabel={preset.label}
        />
        <span className="w-full truncate text-[11px] font-bold text-[#2a211b]">{preset.label}</span>
      </button>
    ))}
  </div>
)

const StudioPanelContent = ({
  current,
  tab,
  themes,
  disabled,
  onUpdateModular,
  onSelectTemplate,
  onSelectClassic,
}: Omit<CharacterStudioTabsProps, 'onTabChange'> & { disabled: boolean }) => {
  const { modular } = current
  const activeId = (value: number) => (current.mode === 'modular' ? value : -1)

  if (tab === 'hair') {
    return (
      <PartGrid
        label="Hair styles"
        options={MODULAR_HAIRS}
        selectedId={activeId(modular.hair)}
        previewFor={(hair) => encodeModularAvatar({ ...modular, hair })}
        themes={themes}
        disabled={disabled}
        onSelect={(hair) => onUpdateModular({ hair })}
      />
    )
  }
  if (tab === 'face') {
    return (
      <PartGrid
        label="Face expressions"
        options={MODULAR_FACES}
        selectedId={activeId(modular.face)}
        previewFor={(face) => encodeModularAvatar({ ...modular, face })}
        themes={themes}
        disabled={disabled}
        onSelect={(face) => onUpdateModular({ face })}
      />
    )
  }
  if (tab === 'body') {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-xs font-bold text-[#5a4a3f]">Quick starter looks</p>
        <div
          role="group"
          aria-label="Starter looks"
          className="grid grid-cols-2 gap-2 sm:grid-cols-4"
        >
          {MODULAR_TEMPLATES.map((template) => (
            <button
              key={template.id}
              type="button"
              disabled={disabled}
              onClick={() => onSelectTemplate(template.config)}
              className={STUDIO_STYLE.optionCard}
            >
              <AvatarSprite
                presetId={encodeModularAvatar(template.config)}
                themes={themes}
                className="h-12 w-8 shrink-0"
                fallbackLabel={template.label}
              />
              <span className="w-full truncate text-[11px] font-bold text-[#2a211b]">
                {template.label}
              </span>
            </button>
          ))}
        </div>
      </div>
    )
  }
  if (tab === 'outfit') {
    return (
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-extrabold text-[#5a4a3f]">Top</span>
          <PartGrid
            label="Tops"
            options={MODULAR_TOPS}
            selectedId={activeId(modular.top)}
            previewFor={(top) => encodeModularAvatar({ ...modular, top })}
            themes={themes}
            disabled={disabled}
            onSelect={(top) => onUpdateModular({ top })}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-extrabold text-[#5a4a3f]">Bottoms</span>
          <PartGrid
            label="Bottoms"
            options={MODULAR_BOTTOMS}
            selectedId={activeId(modular.bottom)}
            previewFor={(bottom) => encodeModularAvatar({ ...modular, bottom })}
            themes={themes}
            disabled={disabled}
            onSelect={(bottom) => onUpdateModular({ bottom })}
          />
        </div>
      </div>
    )
  }
  if (tab === 'accessories') {
    return (
      <PartGrid
        label="Accessories"
        options={MODULAR_ACCESSORIES}
        selectedId={activeId(modular.accessory)}
        previewFor={(accessory) => encodeModularAvatar({ ...modular, accessory })}
        themes={themes}
        disabled={disabled}
        onSelect={(accessory) => onUpdateModular({ accessory })}
      />
    )
  }
  return (
    <ClassicGrid
      current={current}
      themes={themes}
      disabled={disabled}
      onSelectClassic={onSelectClassic}
    />
  )
}

const CharacterStudioTabs = ({
  current,
  tab,
  themes,
  disabled = false,
  onTabChange,
  onUpdateModular,
  onSelectTemplate,
  onSelectClassic,
}: CharacterStudioTabsProps) => (
  <section
    aria-label="Character customization"
    className={`flex min-w-0 flex-col gap-3 p-4 ${STUDIO_STYLE.card}`}
  >
    <div role="tablist" aria-label="Customization categories" className="flex flex-wrap gap-1.5">
      {STUDIO_TABS.map((item) => (
        <button
          key={item.id}
          type="button"
          role="tab"
          aria-selected={tab === item.id}
          onClick={() => onTabChange(item.id)}
          className={STUDIO_STYLE.tabBtn}
        >
          {item.label}
        </button>
      ))}
    </div>
    <div className="max-h-[21rem] min-h-44 overflow-y-auto pr-1">
      <StudioPanelContent
        current={current}
        tab={tab}
        themes={themes}
        disabled={disabled}
        onUpdateModular={onUpdateModular}
        onSelectTemplate={onSelectTemplate}
        onSelectClassic={onSelectClassic}
      />
    </div>
    <div className="border-t-2 border-[#e5d9bc] pt-3">
      <StudioToneBar
        tab={tab}
        modular={current.modular}
        disabled={disabled}
        onUpdateModular={onUpdateModular}
      />
    </div>
  </section>
)

export { CharacterStudioTabs }
