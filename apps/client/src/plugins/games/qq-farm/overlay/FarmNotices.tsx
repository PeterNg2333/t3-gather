import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { farmNoticeText } from './farm-notice.helper.ts'
import { useFarmLocale } from './locale.context.ts'

const FarmNotices = ({
  snapshot,
  notice,
  viewedFarm,
  loading,
}: Pick<FarmOverlayModel, 'snapshot' | 'notice' | 'viewedFarm'> & { loading: boolean }) => {
  const { t } = useFarmLocale()
  const showNotice = farmNoticeText(snapshot.locale, notice)
  return (
    <>
      {loading && (
        <div className="farm-loading" role="status">
          <span>{t('loading')}</span>
        </div>
      )}
      {!loading && !viewedFarm && <div className="farm-toast">{t('farmMissing')}</div>}
      {notice &&
        (!notice.action || !('plotIndex' in notice.action) || notice.tone === 'warning') && (
          <div className="farm-toast" role="status" data-tone={notice.tone}>
            {showNotice}
          </div>
        )}
      <span className="sr-only" role="status">
        {snapshot.busy ? t('saving') : showNotice || ''}
      </span>
    </>
  )
}

export { FarmNotices }
