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

const loadingErrorOf = (snapshot: FarmOverlayModel['snapshot'], loading: boolean): string =>
  loading && snapshot.statusTone === 'error' ? snapshot.statusMessage : ''

const isToastVisible = (notice: FarmOverlayModel['notice'], loadError: string): boolean => {
  if (!notice || notice.message === loadError) return false
  return !notice.action || !('plotIndex' in notice.action) || notice.tone === 'warning'
}

const FarmLoadingBanner = ({ loadError, label }: { loadError: string; label: string }) => (
  <div
    className="farm-loading"
    role={loadError ? 'alert' : 'status'}
    data-tone={loadError ? 'error' : undefined}
  >
    <span>{loadError || label}</span>
  </div>
)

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
  const loadError = loadingErrorOf(snapshot, loading)
  const showToast = isToastVisible(notice, loadError)
  const content = (
    <>
      {loading && <FarmLoadingBanner loadError={loadError} label={t('loading')} />}
      {!loading && !viewedFarm && <div className="farm-toast">{t('farmMissing')}</div>}
      {showToast && notice && (
        <div className="farm-toast" role="status" data-tone={notice.tone}>
          {showNotice}
        </div>
      )}
      <span className="sr-only" role="status">
        {snapshot.busy ? t('saving') : showNotice || loadError}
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
