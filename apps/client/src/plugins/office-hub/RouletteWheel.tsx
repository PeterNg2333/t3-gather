import { Crown, ExternalLink, MapPin, UtensilsCrossed } from 'lucide-react'
import type { OfficeRoulette, RouletteItem } from '@/kernel/sdk.ts'
import { buildGoogleMapsUrl, buildOpenRiceUrl } from '@/shared/helpers/office.helper.ts'
import { ROULETTE_SLICE_COLORS } from './constants.ts'
import { describeWheelSlice, truncateLabel } from './office-hub.helper.ts'
import { useRouletteSpinAnimation } from './office-hub.hooks.ts'

interface RouletteWheelProps {
  spin: OfficeRoulette | null
  district: string
  muted: boolean
  now(): number
}

const WHEEL_SIZE = 216
const WHEEL_CENTER = WHEEL_SIZE / 2
const WHEEL_RADIUS = 96

const RouletteWinnerCard = ({
  mode,
  winner,
  district,
}: {
  mode: OfficeRoulette['mode']
  winner: RouletteItem
  district: string
}) => (
  <div
    role="status"
    aria-live="polite"
    className="flex w-full flex-col gap-2 rounded-xl border border-[#d6c18d] bg-[#fff7e2] p-3 text-center text-[#4a3525]"
  >
    <div className="flex items-center justify-center gap-1.5 text-[11px] font-semibold text-[#8c5a2b]">
      {mode === 'team' ? (
        <>
          <Crown size={13} aria-hidden />
          Selected
        </>
      ) : (
        <>
          <UtensilsCrossed size={13} aria-hidden />
          Lunch pick
        </>
      )}
    </div>
    <p className="truncate text-base font-bold">{winner.label}</p>
    {mode === 'lunch' ? (
      <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5">
        <a
          href={buildOpenRiceUrl(winner.label, winner.openRiceUrl)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 rounded-lg bg-[#d9823b] px-2.5 py-1.5 text-xs font-semibold text-[#fffaf0] hover:bg-[#c5702c]"
        >
          OpenRice
          <ExternalLink size={12} aria-hidden />
        </a>
        <a
          href={buildGoogleMapsUrl(winner.label, district, winner.mapsUrl)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 rounded-lg border border-[#c7b083] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#4a3525] hover:bg-[#f6edd6]"
        >
          <MapPin size={12} aria-hidden />
          Google Maps
        </a>
      </div>
    ) : (
      <p className="text-xs font-medium text-[#8c5a2b]">👑 Crown active for 5 min</p>
    )}
  </div>
)

const RouletteWheelStage = ({
  spin,
  district,
  muted,
  now,
}: {
  spin: OfficeRoulette
  district: string
  muted: boolean
  now(): number
}) => {
  const { initialRemainingMs, rotation, settled } = useRouletteSpinAnimation(spin, now, muted)
  const sliceCount = spin.items.length
  const sliceDeg = 360 / sliceCount
  const winner = spin.items[spin.winnerIndex] ?? spin.items[0]

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="relative flex items-center justify-center pt-3">
        <svg
          width="22"
          height="16"
          viewBox="0 0 22 16"
          aria-hidden="true"
          className="absolute top-0 z-10 drop-shadow-xs"
        >
          <polygon points="11,16 2,2 20,2" fill="#e8b85b" stroke="#4a3525" strokeWidth="2" />
        </svg>
        <div
          className="rounded-full border-[5px] border-[#8b6343] bg-[#5a3e28] shadow-lg"
          style={{
            width: WHEEL_SIZE,
            height: WHEEL_SIZE,
            transform: `rotate(${rotation}deg)`,
            transition:
              initialRemainingMs > 0 && rotation !== 0
                ? `transform ${initialRemainingMs}ms cubic-bezier(0.12, 0.85, 0.22, 1)`
                : 'none',
          }}
        >
          <svg
            width={WHEEL_SIZE}
            height={WHEEL_SIZE}
            viewBox={`0 0 ${WHEEL_SIZE} ${WHEEL_SIZE}`}
            role="img"
            aria-label="Synchronized roulette wheel"
          >
            {spin.items.map((item, index) => {
              const startDeg = index * sliceDeg
              const endDeg = (index + 1) * sliceDeg
              const midDeg = startDeg + sliceDeg / 2
              const color = ROULETTE_SLICE_COLORS[index % ROULETTE_SLICE_COLORS.length] ?? '#e07a5f'
              const maxChars = sliceCount > 8 ? 9 : 13
              return (
                <g key={item.id}>
                  <path
                    d={describeWheelSlice(
                      WHEEL_CENTER,
                      WHEEL_CENTER,
                      WHEEL_RADIUS,
                      startDeg,
                      endDeg,
                    )}
                    fill={color}
                    stroke="#4a3525"
                    strokeWidth="1.5"
                  />
                  <text
                    x={WHEEL_CENTER + WHEEL_RADIUS - 10}
                    y={WHEEL_CENTER}
                    fill="#3a2719"
                    fontSize={sliceCount > 8 ? '9.5' : '10.5'}
                    fontWeight="700"
                    textAnchor="end"
                    dominantBaseline="central"
                    transform={`rotate(${midDeg - 90} ${WHEEL_CENTER} ${WHEEL_CENTER})`}
                  >
                    {truncateLabel(item.label, maxChars)}
                  </text>
                </g>
              )
            })}
            <circle
              cx={WHEEL_CENTER}
              cy={WHEEL_CENTER}
              r="14"
              fill="#f3d285"
              stroke="#4a3525"
              strokeWidth="2.5"
            />
          </svg>
        </div>
      </div>

      {settled && winner ? (
        <RouletteWinnerCard mode={spin.mode} winner={winner} district={district} />
      ) : (
        <p className="text-xs text-[#d6c2a5]">Spinning...</p>
      )}
    </div>
  )
}

const RouletteWheel = ({ spin, district, muted, now }: RouletteWheelProps) => {
  if (!spin) {
    return (
      <div className="rounded-xl border border-dashed border-[#f5e6cc]/20 bg-[#3a2d24]/60 p-4 text-center text-xs text-[#d6c2a5]/80">
        Spin the wheel to pick lunch or a teammate.
      </div>
    )
  }
  return (
    <RouletteWheelStage key={spin.spinId} spin={spin} district={district} muted={muted} now={now} />
  )
}

export { RouletteWheel }
