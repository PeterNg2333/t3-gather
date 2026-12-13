import { useState } from 'react'
import type { ResidentNpc } from './resident-npcs.catalog.ts'

const ACTION_CLASS =
  'min-h-11 rounded-xl border border-white/20 bg-white/10 px-1 py-2 text-center text-sm leading-tight font-medium hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 sm:px-2 sm:text-base'

const ResidentNpcDialog = ({
  resident,
  isSelf,
  respond,
}: {
  resident: ResidentNpc
  isSelf: boolean
  respond: (text: string) => void
}) => {
  const [line, setLine] = useState(0)
  const [reaction, setReaction] = useState<string | null>(null)
  const say = (text: string) => {
    setReaction(text)
    respond(text)
  }
  return (
    <section aria-label="Resident NPC conversation" className="space-y-3 sm:space-y-4">
      <p className="text-sm font-semibold text-amber-200 sm:text-base">
        NPC · {resident.role}
        {resident.nickname && ` · ${resident.name}`}
      </p>
      {isSelf && <p>You look familiar. Are we both waiting for the same build?</p>}
      <p aria-live="polite" className="min-h-16 rounded-xl bg-white/5 p-3">
        {reaction ?? resident.lines[line]}
      </p>
      <div className="grid grid-cols-[1fr_1.3fr_0.9fr] gap-1.5 sm:gap-2">
        <button
          type="button"
          className={ACTION_CLASS}
          onClick={() => {
            setReaction(null)
            setLine((current) => (current + 1) % resident.lines.length)
          }}
        >
          Chat again
        </button>
        <button
          type="button"
          className={ACTION_CLASS}
          onClick={() => say('☕ Cheers! One imaginary coffee, infinite energy.')}
        >
          Share a coffee
        </button>
        <button
          type="button"
          className={ACTION_CLASS}
          onClick={() => say('✋ High five! That shipped better than my last commit.')}
        >
          High five
        </button>
      </div>
    </section>
  )
}

export { ResidentNpcDialog }
