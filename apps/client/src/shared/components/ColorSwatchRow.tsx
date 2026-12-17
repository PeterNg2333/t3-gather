import type { ModularColorOption } from '@/shared/lobby/modular-avatar.catalog.ts'
import { STUDIO_STYLE } from './character-studio.styles.ts'

interface ColorSwatchRowProps {
  label: string
  colors: readonly ModularColorOption[]
  value: number
  onSelect(id: number): void
  disabled?: boolean
}

const ColorSwatchRow = ({
  label,
  colors,
  value,
  onSelect,
  disabled = false,
}: ColorSwatchRowProps) => (
  <div className="flex flex-col gap-1.5">
    <span className="text-xs font-extrabold tracking-wide text-[#5a4a3f]">{label}</span>
    <div role="radiogroup" aria-label={label} className="flex flex-wrap items-center gap-2">
      {colors.map((color) => (
        <button
          key={color.id}
          type="button"
          role="radio"
          aria-checked={value === color.id}
          aria-label={color.label}
          title={color.label}
          disabled={disabled}
          onClick={() => onSelect(color.id)}
          className={STUDIO_STYLE.swatchBtn}
          style={{ backgroundColor: color.hex }}
        />
      ))}
    </div>
  </div>
)

export { ColorSwatchRow }
