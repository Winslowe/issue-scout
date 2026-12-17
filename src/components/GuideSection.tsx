import type { Copy } from '../lib/i18n'

export function GuideSection({ t }: { t: Copy }) {
  return (
    <section className="guide-section">
      <div className="guide-intro">
        <p className="section-kicker">{t.checklistKicker}</p>
        <h2>{t.checklistTitle}</h2>
        <p>{t.checklistDescription}</p>
      </div>
      <ol className="guide-steps">
        <li>
          <span className="step-number">01</span>
          <div>
            <h3><span className="heading-emoji" aria-hidden="true">📖</span>{t.stepOneTitle}</h3>
            <p>{t.stepOneDescription}</p>
          </div>
        </li>
        <li>
          <span className="step-number">02</span>
          <div>
            <h3><span className="heading-emoji" aria-hidden="true">💬</span>{t.stepTwoTitle}</h3>
            <p>{t.stepTwoDescription}</p>
          </div>
        </li>
        <li>
          <span className="step-number">03</span>
          <div>
            <h3><span className="heading-emoji" aria-hidden="true">🚀</span>{t.stepThreeTitle}</h3>
            <p>{t.stepThreeDescription}</p>
          </div>
        </li>
      </ol>
    </section>
  )
}
