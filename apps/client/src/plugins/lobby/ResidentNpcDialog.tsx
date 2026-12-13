import { useState } from 'react'
import type { ResidentNpc } from './resident-npcs.catalog.ts'

const ACTION_CLASS =
  'min-h-11 rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-left hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2'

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
    <section aria-label="Resident NPC conversation" className="space-y-4">
      <p className="font-semibold text-amber-200">
        NPC · {resident.role}
        {resident.nickname && ` · ${resident.name}`}
      </p>
      {isSelf && <p>You look familiar. Are we both waiting for the same build?</p>}
      <p aria-live="polite" className="min-h-16 rounded-xl bg-white/5 p-3">
        {reaction ?? resident.lines[line]}
      </p>
      <div className="grid gap-2 sm:grid-cols-3">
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
