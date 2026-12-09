import { useEffect, useId, useState, useSyncExternalStore } from 'react'
import { describeSkill } from '@/shared/lobby/skill/skill-describe.helper.ts'
import { parseSkillSpec } from '@/shared/lobby/skill/skill-spec.dto.ts'
import type { SkillService } from '@/plugins/lobby/skill/skill.service.ts'

const SKILL_BUTTON = { tickMs: 250 } as const

const BUTTON_CLASS = 'min-h-10 rounded-full px-2 py-1 hover:bg-white/20 disabled:opacity-40 sm:px-3'
const CARD_CLASS =
  'pointer-events-none absolute right-0 top-full z-20 mt-2 hidden w-72 space-y-1 whitespace-normal rounded-xl bg-black/90 p-3 text-left text-sm shadow-lg group-focus-within:block group-hover:block'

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
  if (!parsed?.ok) return null
  const [title, ...details] = describeSkill(parsed.spec)
  const waiting = left > 0 ? ` · ${Math.ceil(left / 1000)} s` : ''
  return (
    <span className="group relative">
      <button
        type="button"
        aria-describedby={cardId}
        disabled={disabled}
        onClick={cast}
        className={BUTTON_CLASS}
      >
        4 Skill
        {waiting && <span className="hidden sm:inline">{waiting}</span>}
      </button>
      <span id={cardId} role="tooltip" className={CARD_CLASS}>
        <strong className="block">{title}</strong>
        {details.map((line) => (
          <span key={line} className="block opacity-80">
            {line}
          </span>
        ))}
      </span>
    </span>
  )
}

export { SkillButton }
