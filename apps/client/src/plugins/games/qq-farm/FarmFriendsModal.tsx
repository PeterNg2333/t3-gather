import clsx from 'clsx'
import { MessageSquare, Send, Shield, Sprout, X } from 'lucide-react'
import { useState } from 'react'
import type { Uid, User } from '@/kernel/sdk.ts'
import { canVisitorStealPlot, evaluatePlot, isDogActive } from './growth.helper.ts'
import type { FarmRoomState, PlayerFarm } from './types.ts'

interface FarmFriendsModalProps {
  initialTab: 'friends' | 'log'
  me: User
  teammates: readonly User[]
  roomState: FarmRoomState | null
  viewedFarm: PlayerFarm | undefined
  ownerId: Uid
  now: number
  onVisit: (uid: Uid) => void
  onInvite: (uid: Uid) => void
  onChat: (uid: Uid) => void
  onClose: () => void
}

const formatRelativeTime = (at: number, now: number): string => {
  const diffSec = Math.max(0, Math.floor((now - at) / 1000))
  if (diffSec < 60) return `${diffSec}s ago`
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  return `${diffHr}h ago`
}

const FarmFriendsModal = ({
  initialTab,
  me,
  teammates,
  roomState,
  viewedFarm,
  ownerId,
  now,
  onVisit,
  onInvite,
  onChat,
  onClose,
}: FarmFriendsModalProps) => {
  const [tab, setTab] = useState<'friends' | 'log'>(initialTab)

  const knownPlayers = new Map<Uid, { uid: Uid; displayName: string }>()
  for (const mate of teammates) {
    if (mate.uid !== me.uid) {
      knownPlayers.set(mate.uid, { uid: mate.uid, displayName: mate.displayName })
    }
  }
  if (roomState) {
    for (const farm of Object.values(roomState.players)) {
      if (farm.uid !== me.uid && !knownPlayers.has(farm.uid)) {
        knownPlayers.set(farm.uid, { uid: farm.uid, displayName: farm.displayName })
      }
    }
  }
  const friendList = Array.from(knownPlayers.values())

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="flex max-h-[82vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border-2 border-[#c69755] bg-[#fff7e2] text-[#452b11] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#e5c994] bg-[#784f26] px-5 py-3 text-[#fff9e8]">
          <h2 className="text-lg font-extrabold">Neighbors & Activity Log</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[#5b3b1b] p-1.5 text-[#fff6dc] hover:bg-[#472d13]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex gap-2 border-b border-[#e5c994] bg-[#f8e7bf] px-5 py-2">
          <button
            type="button"
            onClick={() => setTab('friends')}
            className={clsx(
              'rounded-xl px-4 py-1.5 text-xs font-bold transition',
              tab === 'friends'
                ? 'bg-[#784f26] text-[#fff9e8]'
                : 'bg-[#fff7e2] text-[#5c3d1e] hover:bg-[#fdecc4]',
            )}
          >
            Teammates ({friendList.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('log')}
            className={clsx(
              'rounded-xl px-4 py-1.5 text-xs font-bold transition',
              tab === 'log'
                ? 'bg-[#784f26] text-[#fff9e8]'
                : 'bg-[#fff7e2] text-[#5c3d1e] hover:bg-[#fdecc4]',
            )}
          >
            Farm Log ({viewedFarm?.log.length ?? 0})
          </button>
        </div>

        <div className="overflow-y-auto p-4">
          {tab === 'friends' ? (
            friendList.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#c69755] bg-[#fffdf6] p-6 text-center text-sm text-[#7a5b35]">
                No teammates have joined yet. Invite colleagues from the Lobby to visit and raid
                each other’s farms!
              </div>
            ) : (
              <div className="space-y-2.5">
                {friendList.map((friend) => {
                  const farm = roomState?.players[friend.uid]
                  const stealableCount = farm
                    ? farm.plots.filter((plot) => canVisitorStealPlot(plot, me.uid, now)).length
                    : 0
                  const careCount = farm
                    ? farm.plots.filter((plot) => {
                        const cond = evaluatePlot(plot, now)
                        return cond.dry || cond.weeds > 0 || cond.pests > 0
                      }).length
                    : 0
                  const hasActiveDog = farm ? isDogActive(farm.dog, now) : false

                  return (
                    <div
                      key={friend.uid}
                      className={clsx(
                        'flex flex-col justify-between gap-2 rounded-2xl border p-3 sm:flex-row sm:items-center',
                        ownerId === friend.uid
                          ? 'border-[#65a30d] bg-[#f7fee7]'
                          : 'border-[#dfb878] bg-[#fffdf6]',
                      )}
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-extrabold">{friend.displayName}</span>
                          {farm && (
                            <span className="rounded-full bg-[#fde68a] px-2 py-0.5 text-[10px] font-bold">
                              Lv.{farm.level}
                            </span>
                          )}
                          {hasActiveDog && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                              <Shield className="h-3 w-3" />
                              Dog
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap gap-2 text-[11px] text-[#7a5b35]">
                          {!farm ? (
                            <span>Has not opened QQ Farm yet</span>
                          ) : (
                            <>
                              {stealableCount > 0 && (
                                <span className="font-bold text-[#c2410c]">
                                  {stealableCount} ripe to steal!
                                </span>
                              )}
                              {careCount > 0 && (
                                <span className="font-semibold text-[#15803d]">
                                  {careCount} plots need help
                                </span>
                              )}
                              {stealableCount === 0 && careCount === 0 && (
                                <span className="inline-flex items-center gap-1">
                                  <Sprout className="h-3 w-3" />
                                  Peaceful farm
                                </span>
                              )}
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            onVisit(friend.uid)
                            onClose()
                          }}
                          className="rounded-lg bg-[#65a30d] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#4d7c0f]"
                        >
                          Visit
                        </button>
                        <button
                          type="button"
                          onClick={() => onInvite(friend.uid)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#c69755] bg-[#fff3d1] px-2.5 py-1.5 text-xs font-bold text-[#4b3113] hover:bg-[#fde68a]"
                        >
                          <Send className="h-3 w-3" />
                          Invite
                        </button>
                        <button
                          type="button"
                          onClick={() => onChat(friend.uid)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#c69755] bg-[#fff3d1] px-2.5 py-1.5 text-xs font-bold text-[#4b3113] hover:bg-[#fde68a]"
                        >
                          <MessageSquare className="h-3 w-3" />
                          Chat
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )
          ) : !viewedFarm || viewedFarm.log.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#c69755] bg-[#fffdf6] p-6 text-center text-sm text-[#7a5b35]">
              No activity recorded yet. Plant crops, help teammates, or defend against raiders!
            </div>
          ) : (
            <div className="space-y-2">
              {viewedFarm.log.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-[#e6cca0] bg-[#fffdf6] px-3 py-2 text-xs"
                >
                  <span className="font-medium text-[#452b11]">{entry.message}</span>
                  <span className="shrink-0 text-[10px] font-semibold text-[#8c6c45]">
                    {formatRelativeTime(entry.at, now)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export { FarmFriendsModal }
