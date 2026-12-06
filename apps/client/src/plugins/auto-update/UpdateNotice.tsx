import { useSyncExternalStore } from 'react'

interface UpdateNoticeProps {
  subscribe(listener: () => void): () => void
  get(): string | null
}

const UpdateNotice = ({ subscribe, get }: UpdateNoticeProps) => {
  const version = useSyncExternalStore(subscribe, get)
  if (!version) return null
  return (
    <section
      aria-label="Update available"
      className="flex items-center gap-3 rounded-xl bg-amber-100 px-4 py-2 text-sm text-amber-950 shadow-lg"
    >
      <span>A new version is ready. Reload when you are ready.</span>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="rounded-lg bg-amber-900 px-3 py-1 text-white"
      >
        Reload
      </button>
    </section>
  )
}

export { UpdateNotice }
