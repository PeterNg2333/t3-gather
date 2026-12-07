import { useState } from 'react'
import type { Uid, User } from '@/kernel/sdk.ts'
import { canVisitorStealPlot, evaluatePlot } from '@/plugins/games/qq-farm/model/growth.helper.ts'
import { isDogActive } from '@/plugins/games/qq-farm/model/guard-dog.helper.ts'
import type {
  ActivityEntry,
  ActivityKind,
  FarmRoomState,
  PlayerFarm,
} from '@/plugins/games/qq-farm/model/types.ts'
import type { FarmTextKey } from '@/plugins/games/qq-farm/model/locale.helper.ts'
import { FarmModal } from './FarmModal.tsx'
import { useFarmLocale } from './locale.context.ts'
interface FarmFriendsModalProps {
  initialTab: 'friends' | 'log'
  me: User
  teammates: readonly User[]
  roomState: FarmRoomState | null
  viewedFarm: PlayerFarm | undefined
  ownerId: Uid
  now: number
  onVisit(uid: Uid): void
  onInvite(uid: Uid): void
  onChat(uid: Uid): void
  onClose(): void
}
const LOG_KEYS: Partial<Record<ActivityKind, FarmTextKey>> = {
  harvest: 'logHarvest',
  steal: 'logSteal',
  'dog-bite': 'logBite',
  'help-water': 'logWater',
  'help-weed': 'logWeed',
  'help-spray': 'logSpray',
  'sabotage-weed': 'logPrankWeed',
  'sabotage-pest': 'logPrankPest',
  expand: 'logExpand',
  'upgrade-soil': 'logUpgrade',
  'level-up': 'logLevel',
  't3-voucher': 'logVoucher',
}
const FarmFriendStatus = ({
  farm,
  seat,
  now,
}: {
  farm: PlayerFarm | undefined
  seat: number | undefined
  now: number
}) => {
  const { t } = useFarmLocale()
  if (!farm) return <p className="farm-muted">{t('noFarm')}</p>
  const ripe = farm.plots.filter((plot) => canVisitorStealPlot(plot, seat, now)).length
  const care = farm.plots.filter((plot) => {
    const c = evaluatePlot(plot, now)
    return c.dry || c.weeds || c.pests
  }).length
  return (
    <p className="farm-muted">
      {[
        t('level', { level: farm.level }),
        ripe ? t('ripeCount', { n: ripe }) : care ? t('careCount', { n: care }) : t('peaceful'),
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
  return (
    <article className="farm-row">
      <div className="farm-row-main">
        <strong>{friend.displayName}</strong>
        <FarmFriendStatus farm={farm} seat={seat} now={props.now} />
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

const FarmLogRow = ({ entry, now }: { entry: ActivityEntry; now: number }) => {
  const { t } = useFarmLocale()
  const minutes = Math.max(0, Math.floor((now - entry.at) / 60000))
  const when =
    minutes < 1
      ? t('justNow')
      : minutes < 60
        ? t('minutesAgo', { n: minutes })
        : minutes < 1440
          ? t('hoursAgo', { n: Math.floor(minutes / 60) })
          : t('daysAgo', { n: Math.floor(minutes / 1440) })
  return (
    <div className="farm-row" key={entry.id}>
      <div className="farm-row-main">
        <strong>
          {LOG_KEYS[entry.kind]
            ? t(LOG_KEYS[entry.kind]!, { name: entry.actorName })
            : entry.actorName}
        </strong>
        {!LOG_KEYS[entry.kind] && <span>{entry.message}</span>}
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
  const [tab, setTab] = useState(props.initialTab)
  const farms = Object.values(props.roomState?.players ?? {})
  const friends = [
    ...new Map([...farms, ...props.teammates].map((mate) => [mate.uid, mate])).values(),
  ].filter((mate) => mate.uid !== props.me.uid)
  return (
    <FarmModal title={t(tab === 'log' ? 'log' : 'friends')} onClose={props.onClose}>
      <div className="farm-tabs">
        <button type="button" aria-pressed={tab === 'friends'} onClick={() => setTab('friends')}>
          {t('friends')} ({friends.length})
        </button>
        <button type="button" aria-pressed={tab === 'log'} onClick={() => setTab('log')}>
          {t('log')}
        </button>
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
