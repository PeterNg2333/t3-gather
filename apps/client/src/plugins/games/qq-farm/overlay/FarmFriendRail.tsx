import { useRef, useState } from 'react'
import type { Uid } from '@/kernel/sdk.ts'
import { FARM_ASSET_URLS } from '../assets.manifest.ts'
import { friendRailLayout, homeButtonShown } from '../scene/production-layout.helper.ts'
import { friendsFor } from './friend-rail.helper.ts'
import { useFriendInterest } from './friend-interest.hooks.ts'
import { useFarmLocale } from './locale.context.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'

const FarmFriendShortcut = ({
  friend,
  overlay,
}: {
  friend: ReturnType<typeof friendsFor>[number]
  overlay: FarmOverlayModel
}) => {
  const { t } = useFarmLocale()
  const ref = useFriendInterest<HTMLButtonElement>(
    overlay.channel,
    friend.uid,
    'rail',
    overlay.panel.name === null ||
      overlay.panel.name === 'pasture' ||
      overlay.panel.name === 'workshop',
  )
  const summary = friend.counts
    ? t('friendSummary', friend.counts)
    : t(friend.hasFarm === false ? 'noFarm' : 'loading')
  return (
    <button
      ref={ref}
      className="farm-friend-shortcut"
      type="button"
      disabled={overlay.snapshot.busy}
      aria-current={overlay.snapshot.ownerId === friend.uid ? 'location' : undefined}
      aria-label={`${friend.displayName} · ${summary}`}
      title={`${friend.displayName} · ${summary}`}
      onClick={() => overlay.visit(friend.uid)}
    >
      <strong>{friend.displayName}</strong>
      <span>{summary}</span>
    </button>
  )
}

const FarmFriendRail = ({ overlay, me }: { overlay: FarmOverlayModel; me: Uid }) => {
  const { t } = useFarmLocale()
  const [expanded, expand] = useState(false)
  const toggle = useRef<HTMLButtonElement>(null)
  const layout = friendRailLayout(
    overlay.size,
    expanded,
    homeButtonShown(overlay.own, overlay.panel.name),
  )
  const friends = friendsFor(
    me,
    overlay.teammates,
    overlay.snapshot.roomState,
    overlay.now,
    overlay.snapshot.farmSeats,
  )
  const ready = friends.filter((friend) => (friend.counts?.total ?? 0) > 0).length
  const pending = friends.some((friend) => friend.hasFarm !== false && friend.counts === null)
  const hasFriends = friends.some((friend) => friend.hasFarm !== false)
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
        <b>{pending ? '…' : ready}</b>
      </button>
      {expanded && (
        <>
          <button
            className="farm-button"
            type="button"
            disabled={
              !hasFriends ||
              !overlay.snapshot.ready ||
              overlay.snapshot.busy ||
              overlay.snapshot.findingFriend
            }
            aria-label={t('nextActionableFriend')}
            title={t('nextActionableFriend')}
            onClick={() => overlay.channel.emit('farm:find-next', {})}
          >
            {layout.short ? '→' : t('nextActionableFriend')}
          </button>
          <div className="farm-friend-scroll">
            {friends.map((friend) => (
              <FarmFriendShortcut key={friend.uid} friend={friend} overlay={overlay} />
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
