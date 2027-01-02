import { useRef } from 'react'
import { Volume2, VolumeX } from 'lucide-react'
import type { KernelContext } from '@/kernel/sdk.ts'
import type { LobbyService } from './lobby.service.ts'
import { LOBBY_BGM_CONFIG } from './lobby-bgm.catalog.ts'
import { useLobbyBgm } from './lobby-bgm.hooks.ts'

const BGM_PILL_CLASS =
  'pointer-events-auto absolute top-[calc(clamp(39px,7.2cqw,52px)+4px)] right-2 flex items-center gap-1.5 rounded-xl border border-[#f5b82e8c] bg-linear-to-r from-[#5a1019f0] to-[#3c0a12eb] px-2.5 py-1 text-xs font-semibold text-[#fff5d6] shadow-lg backdrop-blur-xs @max-[480px]:px-1.5 @max-[480px]:py-0.5'

interface LobbyBgmProps {
  ctx: KernelContext
  lobby: LobbyService
  inArena: boolean
}

const LobbyBgm = ({ ctx, lobby, inArena }: LobbyBgmProps) => {
  const iframeRef = useRef<HTMLIFrameElement | null>(null)
  const bgm = useLobbyBgm(ctx, lobby, iframeRef)
  if (!bgm.active) return null

  return (
    <>
      {bgm.embedUrl && (
        <iframe
          ref={iframeRef}
          src={bgm.embedUrl}
          title={LOBBY_BGM_CONFIG.title}
          aria-hidden="true"
          tabIndex={-1}
          allow="autoplay; encrypted-media"
          referrerPolicy="strict-origin-when-cross-origin"
          className="pointer-events-none fixed -left-[9999px] size-px opacity-0"
          onLoad={bgm.onIframeLoad}
        />
      )}
      {bgm.nearHall && !inArena && (
        <section aria-label="大廳賀年音樂" className={BGM_PILL_CLASS}>
          <span aria-hidden="true" className="text-sm">
            🏮
          </span>
          <span className="max-w-[140px] truncate @max-[480px]:max-w-[92px]">
            {LOBBY_BGM_CONFIG.title}
          </span>
          {!bgm.muted && bgm.unlocked && (
            <span className="hidden rounded-full bg-[#f5b82e26] px-1.5 py-0.5 text-[10px] text-[#ffd873] @min-[540px]:inline">
              {bgm.levelPercent}%
            </span>
          )}
          <button
            type="button"
            onClick={bgm.toggleMute}
            aria-pressed={!bgm.muted && bgm.unlocked}
            aria-label={bgm.muted ? '開啟大廳賀年音樂' : '靜音大廳賀年音樂'}
            title={bgm.muted ? '開啟音樂' : '靜音'}
            className="grid size-7 place-items-center rounded-lg border border-[#f5b82e52] bg-[#f5b82e1f] text-[#ffe184] hover:bg-[#f5b82e38]"
          >
            {bgm.muted ? <VolumeX size={15} aria-hidden /> : <Volume2 size={15} aria-hidden />}
          </button>
        </section>
      )}
    </>
  )
}

export { LobbyBgm }
