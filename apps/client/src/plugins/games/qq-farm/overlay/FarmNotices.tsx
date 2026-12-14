import { useCallback, useContext, useState, type ReactNode } from 'react'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { farmNoticeText } from './farm-notice.helper.ts'
import { useFarmLocale } from './locale.context.ts'
import { FarmNoticeContext } from './notice.context.ts'

const FarmDialogNotices = () => {
  const notices = useContext(FarmNoticeContext)
  return (
    <div ref={notices?.register} className="farm-dialog-notices">
      {notices?.content}
    </div>
  )
}

const FarmNotices = ({
  snapshot,
  notice,
  viewedFarm,
  loading,
  children,
}: Pick<FarmOverlayModel, 'snapshot' | 'notice' | 'viewedFarm'> & {
  loading: boolean
  children: ReactNode
}) => {
  const { t } = useFarmLocale()
  const [inDialog, setInDialog] = useState(false)
  const register = useCallback((node: HTMLDivElement | null) => setInDialog(node !== null), [])
  const showNotice = farmNoticeText(snapshot.locale, notice)
  const content = (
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
  return (
    <FarmNoticeContext.Provider value={{ register, content: inDialog ? content : null }}>
      {children}
      {(!inDialog || loading) && content}
    </FarmNoticeContext.Provider>
  )
}

export { FarmNotices, FarmDialogNotices }
