import { DEFAULT_OPTIONS } from '@/plugins/games/big-two/model/constants.ts'
import { buildRulesSections } from '@/plugins/games/big-two/model/rules-text.catalog.ts'
import type { BigTwoOptions } from '@/plugins/games/big-two/model/table.dto.ts'
import { PlayingCard } from './PlayingCard.tsx'

interface RulesTabProps {
  pointValue: number
  options?: BigTwoOptions
}

const SAMPLE_CARDS = [0, 1, 2, 3, 43, 51]

const RulesTab = ({ pointValue, options = DEFAULT_OPTIONS }: RulesTabProps) => {
  const sections = buildRulesSections(pointValue, options)
  return (
    <div className="big-two-rules" aria-label="Rules">
      {sections.map((section) => (
        <section key={section.id} className="big-two-panel">
          <h4>{section.title}</h4>
          <ul>
            {section.lines.map((line, index) => (
              <li key={index}>{line}</li>
            ))}
          </ul>
          {section.id === 'cards' && (
            <div className="big-two-board" aria-label="Card examples">
              {SAMPLE_CARDS.map((card) => (
                <PlayingCard key={card} card={card} small />
              ))}
            </div>
          )}
        </section>
      ))}
    </div>
  )
}

export { RulesTab }
