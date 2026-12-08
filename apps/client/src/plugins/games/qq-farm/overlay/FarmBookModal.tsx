import { useState } from 'react'
import { FARM_ASSET_URLS } from '../assets.manifest.ts'
import { projectProduction } from '../model/production-view.helper.ts'
import { BOOK_MILESTONES, bookComplete } from '../model/book.catalog.ts'
import { bookEntries, type BookCategory } from './book.helper.ts'
import { FarmModal } from './FarmModal.tsx'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { useFarmLocale } from './locale.context.ts'

const FarmBookContents = ({
  overlay,
  category,
}: {
  overlay: FarmOverlayModel
  category: BookCategory
}) => {
  const { locale, t } = useFarmLocale()
  const stock = projectProduction(overlay.myFarm, overlay.now)
  const entries = bookEntries(locale, category, stock)
  const milestone = BOOK_MILESTONES[category]
  const claimed = Boolean((stock.bookRewards ?? 0) & milestone.bit)
  return (
    <>
      <p>
        {t('bookProgress', {
          n: entries.filter((entry) => entry.discovered).length,
          total: entries.length,
        })}
      </p>
      <p>{t('bookMilestone', { n: milestone.coins })}</p>
      <button
        type="button"
        className="farm-button"
        disabled={
          overlay.snapshot.busy || !overlay.myFarm || claimed || !bookComplete(stock, category)
        }
        onClick={() => overlay.dispatch({ type: 'claim-book-milestone', category })}
      >
        {t(claimed ? 'bookMilestoneClaimed' : 'bookMilestoneClaim')}
      </button>
      <div className="farm-item-grid">
        {entries.map((entry) => (
          <article
            key={entry.id}
            className="farm-item farm-book-entry"
            data-discovered={entry.discovered}
          >
            <img src={FARM_ASSET_URLS[entry.asset]} alt="" />
            <strong>{entry.name}</strong>
            <small>{t(entry.discovered ? 'discovered' : 'undiscovered')}</small>
          </article>
        ))}
      </div>
    </>
  )
}
const FarmBookModal = ({ overlay }: { overlay: FarmOverlayModel }) => {
  const { t } = useFarmLocale()
  const [category, select] = useState<BookCategory>('crops')
  const tabs = {
    crops: 'bookCrops',
    animals: 'bookAnimals',
    fish: 'bookFish',
    recipes: 'bookRecipes',
  } as const
  return (
    <FarmModal title={t('encyclopedia')} onClose={overlay.close}>
      <div className="farm-tabs" role="group" aria-label={t('encyclopedia')}>
        {(Object.keys(tabs) as BookCategory[]).map((id) => (
          <button key={id} type="button" aria-pressed={category === id} onClick={() => select(id)}>
            {t(tabs[id])}
          </button>
        ))}
      </div>
      <FarmBookContents overlay={overlay} category={category} />
    </FarmModal>
  )
}
export { FarmBookModal, FarmBookContents }
