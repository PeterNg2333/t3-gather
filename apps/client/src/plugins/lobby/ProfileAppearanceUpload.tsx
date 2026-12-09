import { useState, type ChangeEvent } from 'react'
import type { SessionPort } from '@/kernel/sdk.ts'
import { actionSheetPackage } from '@/shared/assets/action-sheet-package.helper.ts'
import { prepareAppearanceUpload } from '@/shared/assets/appearance-upload.helper.ts'
import { staticAppearancePackage } from '@/shared/assets/static-appearance.helper.ts'

const ProfileAppearanceUpload = ({ session }: { session: SessionPort }) => {
  const [kind, setKind] = useState<'image' | 'actions'>('image')
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0] ?? null
    setFile(selected)
    event.target.value = ''
    setError('')
    setMessage('')
  }

  const replace = async () => {
    const service = session.personalAppearance
    if (!service || !file || busy) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const source = await prepareAppearanceUpload(file)
      const packageData =
        kind === 'actions'
          ? await actionSheetPackage(session.me.uid, source, {
              packageId: 'action-sheet',
              name: 'My action sheet',
            })
          : await staticAppearancePackage(session.me.uid, source, {
              packageId: 'single-image',
              name: 'My image',
            })
      const active = await service.active()
      if (
        active?.ref.packageId === packageData.manifest.packageId &&
        active.ref.versionId === packageData.manifest.versionId
      ) {
        setMessage('This image is already your appearance.')
        return
      }
      await service.publish(packageData.manifest, packageData.payloads)
      setFile(null)
      setMessage('Appearance applied. Preview it in Gallery.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not replace appearance.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-label="Replace appearance" className="space-y-2 rounded-lg bg-black/20 p-3">
      <h3 className="text-sm font-medium">Replace appearance</h3>
      <select
        aria-label="Appearance type"
        value={kind}
        disabled={busy}
        onChange={(event) => {
          setKind(event.target.value as 'image' | 'actions')
          setFile(null)
          setError('')
          setMessage('')
        }}
        className="rounded-lg bg-slate-800 px-3 py-2 text-sm"
      >
        <option value="image">Single image</option>
        <option value="actions">Action sheet (4 × 5)</option>
      </select>
      <input
        type="file"
        aria-label={kind === 'actions' ? 'Choose action sheet' : 'Choose appearance image'}
        accept="image/png,image/webp,image/jpeg,image/svg+xml"
        onChange={choose}
        disabled={busy}
        className="block w-full text-xs"
      />
      {file && (
        <button
          type="button"
          onClick={() => void replace()}
          disabled={busy}
          className="rounded-lg bg-sky-400 px-3 py-2 text-sm text-slate-950 disabled:opacity-50"
        >
          {busy ? 'Replacing…' : 'Use this image'}
        </button>
      )}
      {message && (
        <p role="status" className="text-xs">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="text-xs text-rose-300">
          {error}
        </p>
      )}
    </section>
  )
}

export { ProfileAppearanceUpload }
