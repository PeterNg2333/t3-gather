import { hkText, type HkTycoonLocale } from '../model/locale.helper.ts'

interface RulesModalProps {
  readonly locale: HkTycoonLocale
  readonly onClose: () => void
}

const RulesModal = ({ locale, onClose }: RulesModalProps) => (
  <div className="hkt-modal-backdrop" onClick={onClose}>
    <div
      className="hkt-modal hkt-rules-modal"
      role="dialog"
      aria-label={hkText(locale, 'rulesTitle')}
      onClick={(event) => event.stopPropagation()}
    >
      <div className="hkt-modal-head">
        <span className="hkt-modal-title">{hkText(locale, 'rulesTitle')}</span>
        <button type="button" className="hkt-btn" onClick={onClose}>
          {hkText(locale, 'close')}
        </button>
      </div>
      <div className="hkt-rules-grid">
        <div className="hkt-rule-card">
          <strong>🎲 {hkText(locale, 'ruleFlowTitle')}</strong>
          <p>{hkText(locale, 'ruleFlowBody')}</p>
        </div>
        <div className="hkt-rule-card">
          <strong>🏘️ {hkText(locale, 'ruleBuildTitle')}</strong>
          <p>{hkText(locale, 'ruleBuildBody')}</p>
        </div>
        <div className="hkt-rule-card">
          <strong>🌀 {hkText(locale, 'ruleHkTitle')}</strong>
          <p>{hkText(locale, 'ruleHkBody')}</p>
        </div>
        <div className="hkt-rule-card">
          <strong>🖱️ {hkText(locale, 'ruleControlsTitle')}</strong>
          <p>{hkText(locale, 'ruleControlsBody')}</p>
        </div>
      </div>
    </div>
  </div>
)

export { RulesModal }
