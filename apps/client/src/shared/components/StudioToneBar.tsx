import {
  MODULAR_BOTTOM_COLORS,
  MODULAR_CLOTHING_COLORS,
  MODULAR_HAIR_COLORS,
  MODULAR_SKIN_TONES,
  type ModularAvatarConfig,
} from '@/shared/lobby/modular-avatar.catalog.ts'
import { ColorSwatchRow } from './ColorSwatchRow.tsx'
import type { StudioTab } from './character-studio.helper.ts'

const StudioToneBar = ({
  tab,
  modular,
  disabled,
  onUpdateModular,
}: {
  tab: StudioTab
  modular: ModularAvatarConfig
  disabled: boolean
  onUpdateModular(patch: Partial<ModularAvatarConfig>): void
}) => {
  if (tab === 'hair' || tab === 'accessories') {
    return (
      <ColorSwatchRow
        label="Hair color"
        colors={MODULAR_HAIR_COLORS}
        value={modular.hairColor}
        disabled={disabled}
        onSelect={(hairColor) => onUpdateModular({ hairColor })}
      />
    )
  }
  if (tab === 'face' || tab === 'body') {
    return (
      <ColorSwatchRow
        label="Skin tone"
        colors={MODULAR_SKIN_TONES}
        value={modular.skin}
        disabled={disabled}
        onSelect={(skin) => onUpdateModular({ skin })}
      />
    )
  }
  if (tab === 'outfit') {
    return (
      <div className="flex flex-col gap-2.5">
        <ColorSwatchRow
          label="Top color"
          colors={MODULAR_CLOTHING_COLORS}
          value={modular.topColor}
          disabled={disabled}
          onSelect={(topColor) => onUpdateModular({ topColor })}
        />
        <ColorSwatchRow
          label="Bottoms color"
          colors={MODULAR_BOTTOM_COLORS}
          value={modular.bottomColor}
          disabled={disabled}
          onSelect={(bottomColor) => onUpdateModular({ bottomColor })}
        />
      </div>
    )
  }
  return (
    <p className="text-xs font-medium text-[#6b5a4c]">
      Pick any classic campus character, or switch to Hair / Face / Outfit tabs to customize your
      own look.
    </p>
  )
}

export { StudioToneBar }
