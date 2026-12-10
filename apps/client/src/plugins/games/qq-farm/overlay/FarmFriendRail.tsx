import { useRef, useState } from 'react'
import type { Uid } from '@/kernel/sdk.ts'
import { FARM_ASSET_URLS } from '../assets.manifest.ts'
import { friendRailLayout } from '../scene/production-layout.helper.ts'
import { friendsFor, nextActionableFriend } from './friend-rail.helper.ts'
import { useFarmLocale } from './locale.context.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'

const FarmFriendRail = ({ overlay, me }: { overlay: FarmOverlayModel; me: Uid }) => {
  const { t } = useFarmLocale()
  const [expanded, expand] = useState(false)
  const toggle = useRef<HTMLButtonElement>(null)
  const layout = friendRailLayout(overlay.size, expanded)
  const friends = friendsFor(me, overlay.teammates, overlay.snapshot.roomState, overlay.now)
  const next = nextActionableFriend(friends, overlay.snapshot.ownerId)
  const ready = friends.filter((friend) => friend.counts.total > 0).length
  return (
    <aside
      className="farm-friend-rail"
      aria-label={t('friendsQuickBar')}
      inert={
        overlay.panel.name !== null &&
        overlay.panel.name !== 'pasture' &&
        overlay.panel.name !== 'workshop'
      }
      style={{
        left: layout.left,
        top: layout.top,
        width: layout.width,
        maxHeight: layout.maxHeight,
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && expanded) {
          event.stopPropagation()
          expand(false)
          toggle.current?.focus()
        }
      }}
    >
      <button
        ref={toggle}
        type="button"
        className="farm-friend-toggle"
        aria-expanded={expanded}
        aria-label={t('toggleFriends')}
        title={t('friends')}
        onClick={() => expand(!expanded)}
      >
        <img src={FARM_ASSET_URLS['tool-friends']} alt="" />
        <b>{ready}</b>
      </button>
      {expanded && (
        <>
          <button
            className="farm-button"
            type="button"
            disabled={!next || overlay.snapshot.busy}
            aria-label={t('nextActionableFriend')}
            title={next ? t('nextActionableFriend') : t('noActionableFriends')}
            onClick={() => {
              if (next) overlay.visit(next)
            }}
          >
            {layout.short ? '→' : t('nextActionableFriend')}
          </button>
          <div className="farm-friend-scroll">
            {friends.map((friend) => (
              <button
                key={friend.uid}
                className="farm-friend-shortcut"
                type="button"
                disabled={overlay.snapshot.busy}
                aria-current={overlay.snapshot.ownerId === friend.uid ? 'location' : undefined}
                aria-label={`${friend.displayName} · ${t('friendSummary', friend.counts)}`}
                title={`${friend.displayName} · ${t('friendSummary', friend.counts)}`}
                onClick={() => overlay.visit(friend.uid)}
              >
                <strong>{friend.displayName}</strong>
                <span>{friend.hasFarm ? t('friendSummary', friend.counts) : t('noFarm')}</span>
              </button>
            ))}
          </div>
          <button
            type="button"
            className="farm-button secondary"
            onClick={() => overlay.open('friends')}
          >
            {t('allFriends')}
          </button>
        </>
      )}
    </aside>
  )
}
export { FarmFriendRail }
