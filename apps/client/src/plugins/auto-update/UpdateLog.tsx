import { useState } from 'react'
import { UPDATE_LOG } from './update-log.catalog.ts'

const UpdateLog = ({ onRead }: { onRead(): Promise<void> }) => {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  return (
    <section aria-label="Feature and fix notes" className="space-y-5 p-4 text-sm">
      {UPDATE_LOG.map((release) => (
        <article key={release.id} className="space-y-3">
          <header>
            <p className="text-xs opacity-60">
              <time dateTime={release.date}>{release.date}</time>
            </p>
            <h3 className="mt-1 text-lg font-semibold">{release.title}</h3>
          </header>
          <ul className="space-y-3">
            {release.entries.map((entry) => (
              <li key={entry.text} className="flex gap-3">
                <span
                  className={`h-fit shrink-0 rounded-md px-2 py-1 text-xs font-semibold ${entry.kind === 'feature' ? 'bg-emerald-400/15 text-emerald-300' : 'bg-sky-400/15 text-sky-300'}`}
                >
                  {entry.kind === 'feature' ? 'Feature' : 'Fix'}
                </span>
                <p className="leading-6">{entry.text}</p>
              </li>
            ))}
          </ul>
        </article>
      ))}
      <button
        type="button"
        onClick={async () => {
          setSaving(true)
          setError('')
          try {
            await onRead()
          } catch {
            setError('Could not save read status. Try again.')
          } finally {
            setSaving(false)
          }
        }}
        disabled={saving}
        className="min-h-11 w-full rounded-xl bg-(--accent) px-4 py-2 font-semibold text-slate-950"
      >
        {saving ? 'Saving…' : 'Got it'}
      </button>
      {error && <p role="alert">{error}</p>}
      <p className="text-xs opacity-60">
        Each version appears automatically once. Open history again from Settings.
      </p>
    </section>
  )
}

export { UpdateLog }
