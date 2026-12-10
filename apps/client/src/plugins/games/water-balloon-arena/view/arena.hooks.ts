import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { GameRuntimeContext } from '@/kernel/sdk.ts'
import type { AvatarLookup } from './ArenaBoard.tsx'
import {
  ArenaSession,
  initialView,
} from '@/plugins/games/water-balloon-arena/session/arena-session.service.ts'
import type { ArenaFrame } from '@/plugins/games/water-balloon-arena/model/arena.dto.ts'
import {
  COMPUTER_AVATAR,
  COMPUTER_UID,
} from '@/plugins/games/water-balloon-arena/model/bot.helper.ts'
import { STUN_SERVERS } from '@/plugins/games/water-balloon-arena/session/peer.helper.ts'
import { PracticeSession } from '@/plugins/games/water-balloon-arena/session/practice-session.service.ts'

type Runtime = Pick<
  GameRuntimeContext,
  'openRoom' | 'openRelay' | 'location' | 'me' | 'now' | 'teammates' | 'avatarArt'
>

const useArenaSession = ({ openRoom, openRelay, location, me }: Runtime) => {
  const [view, setView] = useState(initialView)
  const session = useRef<ArenaSession | null>(null)
  const { roomId } = location
  const { uid } = me
  useEffect(() => {
    const current = new ArenaSession(openRoom<unknown>(roomId), uid, setView, {
      iceServers: STUN_SERVERS,
      openRelay: (round) => openRelay(`${roomId}~${round}`),
    })
    session.current = current
    return () => {
      session.current = null
      current.dispose()
    }
  }, [openRoom, openRelay, roomId, uid])
  return { view, session }
}

const useClock = (now: () => number) => {
  const [clock, setClock] = useState(now)
  useEffect(() => {
    const timer = setInterval(() => setClock(now()), 1000)
    return () => clearInterval(timer)
  }, [now])
  return clock
}

const usePractice = (player: { uid: string; name: string }) => {
  const practice = useRef<PracticeSession | null>(null)
  const [frame, setFrame] = useState<ArenaFrame | null>(null)
  useEffect(() => () => practice.current?.stop(), [])
  const start = () => {
    practice.current?.stop()
    const current = new PracticeSession(player, setFrame)
    practice.current = current
    current.start()
  }
  const leave = () => {
    practice.current?.stop()
    practice.current = null
    setFrame(null)
  }
  return { frame, practice, start, leave }
}

const useAvatarLookup = ({ me, teammates, avatarArt }: Runtime): AvatarLookup => {
  const follow = useCallback(
    (notify: () => void) => teammates.subscribe(() => notify()),
    [teammates],
  )
  const team = useSyncExternalStore(follow, () => teammates.get())
  return (uid, facing) => {
    if (uid === me.uid) return avatarArt(me.avatar, facing)
    if (uid === COMPUTER_UID) return avatarArt(COMPUTER_AVATAR, facing)
    const spec = team.find((member) => member.uid === uid)?.avatar
    return spec ? avatarArt(spec, facing) : null
  }
}

export { useArenaSession, useAvatarLookup, useClock, usePractice }
