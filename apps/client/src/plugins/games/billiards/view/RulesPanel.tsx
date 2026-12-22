import type { MatchRules } from '@/plugins/games/billiards/model/billiards.types.ts'
import {
  ASSIST_LEVELS,
  DIFFICULTIES,
  EIGHT_BALL_RULES,
  FOUL_ZONES,
  GAME_VARIANTS,
  RACE_TARGETS,
} from '@/plugins/games/billiards/model/constants.ts'
import { useEscapeKey } from './table-input.hooks.ts'
import {
  ASSIST_LABELS,
  DIFFICULTY_LABELS,
  EIGHT_BALL_RULE_LABELS,
  FOUL_ZONE_LABELS,
  RACE_LABELS,
  VARIANT_LABELS,
  VIEW_TEXT,
} from './view-text.catalog.ts'

interface RulesPanelProps {
  rules: MatchRules
  editable: boolean
  readOnlyReason: string | null
  onChange: (patch: Partial<MatchRules>) => void
  onClose: () => void
}

const RulesPanel = ({ rules, editable, readOnlyReason, onChange, onClose }: RulesPanelProps) => {
  useEscapeKey(onClose)

  return (
    <div
      className="billiards-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Table rules"
    >
      <div className="billiards-modal">
        <div className="billiards-modal-head">
          <h3>Table Rules & Mode</h3>
          <button type="button" className="billiards-chip billiards-chip-compact" onClick={onClose}>
            {VIEW_TEXT.close}
          </button>
        </div>
        {readOnlyReason && <p className="billiards-hint">{readOnlyReason}</p>}
        <div className="billiards-rule-group">
          <span className="billiards-rule-label">Game Mode</span>
          <div className="billiards-row">
            {GAME_VARIANTS.map((variant) => (
              <button
                key={variant}
                type="button"
                className="billiards-chip"
                aria-pressed={rules.variant === variant}
                disabled={!editable}
                title={VARIANT_LABELS[variant].hint}
                onClick={() => onChange({ variant })}
              >
                {VARIANT_LABELS[variant].label}
              </button>
            ))}
          </div>
          <p className="billiards-hint">{VARIANT_LABELS[rules.variant].hint}</p>
        </div>

        <div className="billiards-rule-group">
          <span className="billiards-rule-label">Table Difficulty</span>
          <div className="billiards-row">
            {DIFFICULTIES.map((difficulty) => (
              <button
                key={difficulty}
                type="button"
                className="billiards-chip"
                aria-pressed={rules.difficulty === difficulty}
                disabled={!editable}
                title={DIFFICULTY_LABELS[difficulty].hint}
                onClick={() =>
                  onChange(difficulty === 'pro' ? { difficulty, maxAssist: 0 } : { difficulty })
                }
              >
                {DIFFICULTY_LABELS[difficulty].label}
              </button>
            ))}
          </div>
          <p className="billiards-hint">{DIFFICULTY_LABELS[rules.difficulty].hint}</p>
        </div>

        <div className="billiards-rule-group">
          <span className="billiards-rule-label">Foul Placement</span>
          <div className="billiards-row">
            {FOUL_ZONES.map((zone) => (
              <button
                key={zone}
                type="button"
                className="billiards-chip"
                aria-pressed={rules.foulZone === zone}
                disabled={!editable}
                onClick={() => onChange({ foulZone: zone })}
              >
                {FOUL_ZONE_LABELS[zone]}
              </button>
            ))}
          </div>
        </div>

        {rules.variant === '8-ball' && (
          <div className="billiards-rule-group">
            <span className="billiards-rule-label">8-Ball Pocket Rule</span>
            <div className="billiards-row">
              {EIGHT_BALL_RULES.map((rule) => (
                <button
                  key={rule}
                  type="button"
                  className="billiards-chip"
                  aria-pressed={rules.eightBallRule === rule}
                  disabled={!editable}
                  onClick={() => onChange({ eightBallRule: rule })}
                >
                  {EIGHT_BALL_RULE_LABELS[rule]}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="billiards-rule-group">
          <span className="billiards-rule-label">Max Aim Assist</span>
          <div className="billiards-row">
            {ASSIST_LEVELS.map((level) => (
              <button
                key={level}
                type="button"
                className="billiards-chip"
                aria-pressed={rules.maxAssist === level}
                disabled={!editable}
                onClick={() => onChange({ maxAssist: level })}
              >
                {ASSIST_LABELS[level].label}
              </button>
            ))}
          </div>
        </div>

        <div className="billiards-rule-group">
          <span className="billiards-rule-label">Match Length</span>
          <div className="billiards-row">
            {RACE_TARGETS.map((raceTo) => (
              <button
                key={raceTo}
                type="button"
                className="billiards-chip"
                aria-pressed={rules.raceTo === raceTo}
                disabled={!editable}
                onClick={() => onChange({ raceTo })}
              >
                {RACE_LABELS[raceTo]}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

export { RulesPanel }
