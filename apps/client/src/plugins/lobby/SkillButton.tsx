import { useEffect, useId, useState, useSyncExternalStore } from 'react'
import { Zap } from 'lucide-react'
import { EFFECT_TILE, KEY_CLASS } from './shortcut.constants.ts'
import { describeSkill } from '@/shared/lobby/skill/skill-describe.helper.ts'
import { parseSkillSpec } from '@/shared/lobby/skill/skill-spec.dto.ts'
import type { SkillService } from '@/plugins/lobby/skill/skill.service.ts'

const SKILL_BUTTON = { tickMs: 250 } as const

const CARD_CLASS =
  'pointer-events-none absolute left-full top-1/2 z-10 ml-2 hidden w-[min(57cqw,19rem)] -translate-y-1/2 rounded-xl bg-slate-950/95 p-2 text-left text-[10px] leading-3 text-white shadow-lg group-focus-within:block group-hover:block @min-[560px]:space-y-1 @min-[560px]:p-3 @min-[560px]:text-sm'
const LINE_CLASS = 'block opacity-80'
const FLAVOR_CLASS = `${LINE_CLASS} [@media(max-height:30rem)]:hidden`

const useCooldown = (skills: SkillService): number => {
  const [left, setLeft] = useState(() => skills.castReadyInMs())
  useEffect(() => {
    const timer = setInterval(() => setLeft(skills.castReadyInMs()), SKILL_BUTTON.tickMs)
    return () => clearInterval(timer)
  }, [skills])
  return left
}

const SkillButton = ({
  skills,
  cast,
  disabled,
}: {
  skills: SkillService
  cast: () => void
  disabled: boolean
}) => {
  const doc = useSyncExternalStore(skills.subscribe, () => skills.mine())
  const left = useCooldown(skills)
  const cardId = useId()
  const parsed = doc ? parseSkillSpec(doc.spec) : null
  if (!parsed?.ok)
    return (
      <button
        type="button"
        className={EFFECT_TILE}
        disabled={disabled}
        onClick={cast}
        aria-label="4 Empty skill slot"
        title="No saved skill"
      >
        <Zap size={24} className="text-amber-200/55" />
        <kbd className={KEY_CLASS}>4</kbd>
      </button>
    )
  const [title, ...details] = describeSkill(parsed.spec)
  const waiting = left > 0 ? ` · ${Math.ceil(left / 1000)} s` : ''
  return (
    <span className="group relative">
      <button
        type="button"
        aria-describedby={cardId}
        disabled={disabled}
        onClick={cast}
        className={EFFECT_TILE}
        aria-label={'4 Skill' + waiting}
      >
        {waiting ? (
          <span className="text-xs text-amber-200">{Math.ceil(left / 1000)} s</span>
        ) : (
          <Zap size={24} className="text-amber-300" />
        )}
        <kbd className={KEY_CLASS}>4</kbd>
      </button>
      <span id={cardId} role="tooltip" className={CARD_CLASS}>
        <strong className="block">{title}</strong>
        {details.map((line) => (
          <span key={line} className={line === parsed.spec.flavor ? FLAVOR_CLASS : LINE_CLASS}>
            {line}
          </span>
        ))}
      </span>
    </span>
  )
}

export { SkillButton }
