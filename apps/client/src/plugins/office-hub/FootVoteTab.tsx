import { Shuffle } from 'lucide-react'
import { useState } from 'react'
import type { KernelContext, LunchPlace, OfficePoll, OfficePort } from '@/kernel/sdk.ts'
import { OFFICE_LIMITS } from '@/shared/data/office.dto.ts'
import { formatCountdown } from '@/shared/helpers/office.helper.ts'
import { DEFAULT_LUNCH_PLACES, OFFICE_HUB_CONFIG } from './constants.ts'
import { isPollActive, pickRandomItems } from './office-hub.helper.ts'
import { useOfficeTicker } from './office-hub.hooks.ts'
import type { FootVoteCounts, OfficeHubService } from './office-hub.service.ts'

interface FootVoteTabProps {
  ctx: KernelContext
  service: OfficeHubService
  office: OfficePort | undefined
  lunchPlaces: readonly LunchPlace[]
  footVote: FootVoteCounts | null
  meUid: string | null
  poll: OfficePoll | null
}

const INPUT_CLASS =
  'rounded-lg border border-[#f5e6cc]/15 bg-[#3a2d24] px-2.5 py-1.5 text-xs text-[#fdf8f0] placeholder:text-[#c7b59e]/60 outline-none focus-visible:border-[#e9b872]'

const ActivePollCard = ({
  poll,
  footVote,
  now,
  canEnd,
  busy,
  onEnd,
}: {
  poll: OfficePoll
  footVote: FootVoteCounts | null
  now: number
  canEnd: boolean
  busy: boolean
  onEnd: () => void
}) => {
  const tally = footVote?.pollId === poll.id ? footVote : null
  const countA = tally?.countA ?? 0
  const countB = tally?.countB ?? 0
  const totalVotes = countA + countB
  const percentA = totalVotes > 0 ? Math.round((countA / totalVotes) * 100) : 50

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-[#d6c18d] bg-[#fff7e2] p-3 text-[#4a3525]">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold text-[#8c5a2b]">Active vote</p>
          <p className="text-sm font-bold">{poll.question}</p>
        </div>
        <span className="shrink-0 rounded-md bg-[#efe2c2] px-2 py-0.5 font-mono text-xs font-semibold text-[#513a25]">
          {formatCountdown(poll.endsAt - now)}
        </span>
      </div>
      <div className="flex flex-col gap-1 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate font-semibold text-[#2b6cb0]">A: {poll.optionA}</span>
          <span className="shrink-0 font-bold text-[#2b6cb0]">{countA}</span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="truncate font-semibold text-[#c05621]">B: {poll.optionB}</span>
          <span className="shrink-0 font-bold text-[#c05621]">{countB}</span>
        </div>
        <div className="flex h-2 w-full overflow-hidden rounded-full bg-[#e6d7b8]">
          <div
            className="bg-[#5b9bd5] transition-all duration-300"
            style={{ width: `${percentA}%` }}
          />
          <div
            className="bg-[#e07a3d] transition-all duration-300"
            style={{ width: `${100 - percentA}%` }}
          />
        </div>
      </div>
      <p className="text-[11px] text-[#6b523d]">
        Stand on Zone A or Zone B beside the plaza fountain.
      </p>
      {canEnd && (
        <button
          type="button"
          disabled={busy}
          onClick={onEnd}
          className="self-start rounded-lg border border-[#d4a492] bg-[#f8e6df] px-2.5 py-1 text-xs font-semibold text-[#9b3d28] hover:bg-[#f2d6cb] disabled:opacity-40"
        >
          End poll
        </button>
      )}
    </div>
  )
}

const FootVotePresets = ({
  lunchPlaces,
  onApply,
}: {
  lunchPlaces: readonly LunchPlace[]
  onApply: (question: string, optionA: string, optionB: string) => void
}) => (
  <div className="flex flex-col gap-1.5">
    <span className="text-[11px] font-medium text-[#d6c2a5]">Quick fill</span>
    <div className="flex flex-wrap gap-1">
      {OFFICE_HUB_CONFIG.footVotePresets.map((preset) => (
        <button
          key={preset.label}
          type="button"
          onClick={() => onApply(preset.question, preset.optionA, preset.optionB)}
          className="rounded-md bg-[#3a2d24] px-2 py-1 text-[11px] text-[#f2e5d2] hover:bg-[#49392e]"
        >
          {preset.label}
        </button>
      ))}
      <button
        type="button"
        onClick={() => {
          const sourceNames =
            lunchPlaces.length >= 2
              ? lunchPlaces.map((place) => place.name)
              : DEFAULT_LUNCH_PLACES.map((place) => place.name)
          const picked = pickRandomItems(sourceNames, 2)
          onApply(
            'Where should we go for lunch?',
            (picked[0] ?? 'Option A').slice(0, OFFICE_LIMITS.optionMax),
            (picked[1] ?? 'Option B').slice(0, OFFICE_LIMITS.optionMax),
          )
        }}
        className="inline-flex items-center gap-1 rounded-md bg-[#3a2d24] px-2 py-1 text-[11px] text-[#f2e5d2] hover:bg-[#49392e]"
      >
        <Shuffle size={11} aria-hidden />2 from Lunch List
      </button>
    </div>
  </div>
)

const FootVoteForm = ({
  ctx,
  office,
  lunchPlaces,
  busy,
  onBusyChange,
}: {
  ctx: KernelContext
  office: OfficePort | undefined
  lunchPlaces: readonly LunchPlace[]
  busy: boolean
  onBusyChange: (busy: boolean) => void
}) => {
  const [question, setQuestion] = useState('')
  const [optionA, setOptionA] = useState('')
  const [optionB, setOptionB] = useState('')
  const [durationMs, setDurationMs] = useState<number>(
    OFFICE_HUB_CONFIG.pollDurationPresets[1]?.ms ?? 60_000,
  )
  const [error, setError] = useState<string | null>(null)

  return (
    <>
      <FootVotePresets
        lunchPlaces={lunchPlaces}
        onApply={(nextQuestion, nextA, nextB) => {
          setQuestion(nextQuestion)
          setOptionA(nextA)
          setOptionB(nextB)
          setError(null)
        }}
      />

      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (!office) return
          const cleanQuestion = question.trim()
          const cleanA = optionA.trim()
          const cleanB = optionB.trim()
          if (!cleanQuestion || !cleanA || !cleanB) {
            setError('Enter a question and both options.')
            return
          }
          setError(null)
          onBusyChange(true)
          void office
            .startPoll({ question: cleanQuestion, optionA: cleanA, optionB: cleanB, durationMs })
            .then(() =>
              ctx.host.toast('Foot Vote started in the central plaza!', { tone: 'success' }),
            )
            .catch((startError: unknown) => {
              setError(startError instanceof Error ? startError.message : 'Could not start poll.')
            })
            .finally(() => onBusyChange(false))
        }}
        className="flex flex-col gap-2"
      >
        <label className="flex flex-col gap-1 text-xs">
          <span className="font-medium text-[#d6c2a5]">Question</span>
          <input
            type="text"
            value={question}
            maxLength={OFFICE_LIMITS.questionMax}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="What should we decide?"
            className={INPUT_CLASS}
          />
        </label>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-xs">
            <span className="font-medium text-[#9ec5e6]">Option A (West pad)</span>
            <input
              type="text"
              value={optionA}
              maxLength={OFFICE_LIMITS.optionMax}
              onChange={(event) => setOptionA(event.target.value)}
              placeholder="Left option"
              className={INPUT_CLASS}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span className="font-medium text-[#efb47f]">Option B (East pad)</span>
            <input
              type="text"
              value={optionB}
              maxLength={OFFICE_LIMITS.optionMax}
              onChange={(event) => setOptionB(event.target.value)}
              placeholder="Right option"
              className={INPUT_CLASS}
            />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-[#d6c2a5]">Duration:</span>
          {OFFICE_HUB_CONFIG.pollDurationPresets.map((preset) => (
            <button
              key={preset.label}
              type="button"
              aria-pressed={durationMs === preset.ms}
              onClick={() => setDurationMs(preset.ms)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                durationMs === preset.ms
                  ? 'bg-[#fff7e2] text-[#4a3525]'
                  : 'bg-[#3a2d24] text-[#e6d7c3] hover:bg-[#49392e]'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>
        {error && (
          <p role="alert" className="text-xs text-[#f29b88]">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={!office || busy}
          className="rounded-lg bg-[#d9823b] px-3 py-2 text-xs font-bold text-[#231912] hover:bg-[#e5934e] disabled:opacity-40"
        >
          {busy ? 'Starting...' : 'Start Foot Vote'}
        </button>
      </form>
    </>
  )
}

const FootVoteTab = ({
  ctx,
  service,
  office,
  lunchPlaces,
  footVote,
  meUid,
  poll,
}: FootVoteTabProps) => {
  const [busy, setBusy] = useState(false)
  const now = useOfficeTicker(Boolean(poll), () => service.now(), 1000)
  const activePoll = isPollActive(poll, now) ? poll : null

  return (
    <div className="flex flex-col gap-3">
      {activePoll && (
        <ActivePollCard
          poll={activePoll}
          footVote={footVote}
          now={now}
          canEnd={meUid === activePoll.creatorUid}
          busy={busy}
          onEnd={() => {
            if (!office) return
            setBusy(true)
            void office
              .clearPoll()
              .then(() => ctx.host.toast('Foot Vote ended.'))
              .catch((endError: unknown) => {
                ctx.host.toast(
                  endError instanceof Error ? endError.message : 'Could not end poll.',
                  { tone: 'error' },
                )
              })
              .finally(() => setBusy(false))
          }}
        />
      )}
      <FootVoteForm
        ctx={ctx}
        office={office}
        lunchPlaces={lunchPlaces}
        busy={busy}
        onBusyChange={setBusy}
      />
    </div>
  )
}

export { FootVoteTab }
