import { useState } from 'react'
import type { Uid, User } from '@/kernel/sdk.ts'
import { friendActionCounts } from '../model/production-view.helper.ts'
import { isDogActive } from '@/plugins/games/qq-farm/model/guard-dog.helper.ts'
import type {
  ActivityEntry,
  FarmRoomState,
  PlayerFarm,
} from '@/plugins/games/qq-farm/model/types.ts'
import { farmActivityText } from '@/plugins/games/qq-farm/model/locale.helper.ts'
import { FarmModal } from './FarmModal.tsx'
import { useFarmLocale } from './locale.context.ts'
import { useFriendInterest } from './friend-interest.hooks.ts'
import { friendsFor } from './friend-rail.helper.ts'
import type { FarmRuntime } from '../farm.sync.ts'
interface FarmFriendsModalProps {
  initialTab: 'friends' | 'log'
  me: User
  teammates: readonly User[]
  roomState: FarmRoomState | null
  farmSeats: Readonly<Record<Uid, number>> | null
  channel: FarmRuntime['channel']
  viewedFarm: PlayerFarm | undefined
  ownerId: Uid
  now: number
  onVisit(uid: Uid): void
  onInvite(uid: Uid): void
  onChat(uid: Uid): void
  onClose(): void
}
const FarmFriendStatus = ({
  farm,
  seat,
  now,
  known,
}: {
  farm: PlayerFarm | undefined
  seat: number | undefined
  now: number
  known: boolean | null
}) => {
  const { t } = useFarmLocale()
  if (!farm) return <p className="farm-muted">{t(known === false ? 'noFarm' : 'loading')}</p>
  const counts = friendActionCounts(farm, seat, now)
  return (
    <p className="farm-muted">
      {[
        t('level', { level: farm.level }),
        t('friendSummary', counts),
        isDogActive(farm.dog, now) ? '🛡' : '',
      ].join(' · ')}
    </p>
  )
}

interface FarmFriendRowProps extends FarmFriendsModalProps {
  friend: Pick<User, 'uid' | 'displayName'>
  seat: number | undefined
}
const FarmFriendRow = ({ friend, seat, ...props }: FarmFriendRowProps) => {
  const { t } = useFarmLocale()
  const farm = props.roomState?.players[friend.uid]
  const ref = useFriendInterest<HTMLElement>(props.channel, friend.uid, 'friends')
  return (
    <article ref={ref} className="farm-row">
      <div className="farm-row-main">
        <strong>{friend.displayName}</strong>
        <FarmFriendStatus
          farm={farm}
          seat={seat}
          now={props.now}
          known={props.farmSeats === null ? null : Object.hasOwn(props.farmSeats, friend.uid)}
        />
        <div className="farm-actions">
          <button
            type="button"
            className="farm-button"
            onClick={() => {
              props.onVisit(friend.uid)
              props.onClose()
            }}
          >
            {t('visit')}
          </button>
          <button
            type="button"
            className="farm-button secondary"
            onClick={() => props.onInvite(friend.uid)}
          >
            {t('invite')}
          </button>
          <button
            type="button"
            className="farm-button secondary"
            onClick={() => props.onChat(friend.uid)}
          >
            {t('chat')}
          </button>
        </div>
      </div>
    </article>
  )
}

const formatRelativeMinutes = (
  minutes: number,
  t: ReturnType<typeof useFarmLocale>['t'],
): string => {
  if (minutes < 1) return t('justNow')
  if (minutes < 60) return t('minutesAgo', { n: minutes })
  if (minutes < 1440) return t('hoursAgo', { n: Math.floor(minutes / 60) })
  return t('daysAgo', { n: Math.floor(minutes / 1440) })
}

const FarmLogRow = ({ entry, now }: { entry: ActivityEntry; now: number }) => {
  const { locale, t } = useFarmLocale()
  const minutes = Math.max(0, Math.floor((now - entry.at) / 60000))
  const when = formatRelativeMinutes(minutes, t)
  return (
    <div className="farm-row" key={entry.id}>
      <div className="farm-row-main">
        <strong>{farmActivityText(locale, entry.kind, entry.actorName)}</strong>
        <span className="farm-muted">{when}</span>
      </div>
    </div>
  )
}

const FarmActivityList = ({ farm, now }: { farm: PlayerFarm | undefined; now: number }) => {
  const { t } = useFarmLocale()
  const entries = farm?.log ?? []
  return (
    <>
      {entries.map((entry) => (
        <FarmLogRow key={entry.id} entry={entry} now={now} />
      ))}
      {!farm?.log.length && <p className="farm-empty farm-muted">{t('noLog')}</p>}
    </>
  )
}

const FarmFriendList = ({
  friends,
  ...props
}: FarmFriendsModalProps & { friends: readonly Pick<User, 'uid' | 'displayName'>[] }) => {
  const { t } = useFarmLocale()
  const seat = props.roomState?.players[props.me.uid]?.seat
  return (
    <>
      {friends.map((friend) => (
        <FarmFriendRow key={friend.uid} {...props} friend={friend} seat={seat} />
      ))}
      {friends.length === 0 && <p className="farm-empty farm-muted">{t('noFriends')}</p>}
    </>
  )
}

const FarmFriendsModal = (props: FarmFriendsModalProps) => {
  const { t } = useFarmLocale()
  const own = props.ownerId === props.me.uid
  const [selectedTab, setTab] = useState(props.initialTab)
  const tab = own ? selectedTab : 'friends'
  const friends = friendsFor(
    props.me.uid,
    props.teammates,
    props.roomState,
    props.now,
    props.farmSeats,
  )
  return (
    <FarmModal title={t(tab === 'log' ? 'log' : 'friends')} onClose={props.onClose}>
      <div className="farm-tabs">
        <button type="button" aria-pressed={tab === 'friends'} onClick={() => setTab('friends')}>
          {t('friends')} ({friends.length})
        </button>
        {own && (
          <button type="button" aria-pressed={tab === 'log'} onClick={() => setTab('log')}>
            {t('log')}
          </button>
        )}
      </div>
      {tab === 'friends' ? (
        <FarmFriendList {...props} friends={friends} />
      ) : (
        <FarmActivityList farm={props.viewedFarm} now={props.now} />
      )}
    </FarmModal>
  )
}
export { FarmFriendsModal }
