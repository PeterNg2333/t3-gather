import { useEffect, useState } from 'react'
import { migrateLegacyAppearance, type SessionPort } from '@/kernel/sdk.ts'
import type { AppearanceManifest, AppearanceRef } from '@/shared/assets/appearance-package.dto.ts'

type PersonalRef = Extract<AppearanceRef, { source: 'personal' }>

const useGalleryPersonal = (session: SessionPort) => {
  const [manifest, setManifest] = useState<AppearanceManifest | null>(null)
  const [ref, setRef] = useState<PersonalRef | null>(null)
  const [thumbnail, setThumbnail] = useState<string | null>(null)
  const [retry, setRetry] = useState(0)
  const [error, setError] = useState(false)
  const [migrationError, setMigrationError] = useState('')
  const current = session.me.appearanceRef

  useEffect(() => {
    const service = session.personalAppearance
    if (!service) return
    let disposed = false
    let objectUrl: string | null = null
    void migrateLegacyAppearance(session)
      .catch(async (cause: unknown) => {
        const active = await service.active()
        if (!active && !disposed)
          setMigrationError(
            cause instanceof Error ? cause.message : 'The original image could not be migrated.',
          )
      })
      .then(() => service.active())
      .then(async (active) => {
        if (disposed) return
        if (!active) {
          setRef(null)
          setManifest(null)
          setError(current?.source === 'personal')
          return
        }
        setMigrationError('')
        setRef(active.ref)
        setManifest(active.manifest)
        const image = await service.payload(active.ref, active.manifest.thumbnailId, 'gallery')
        if (disposed) return
        if (!image) {
          setError(true)
          return
        }
        objectUrl = URL.createObjectURL(image)
        setThumbnail(objectUrl)
        setError(false)
      })
      .catch(() => {
        if (!disposed) setError(true)
      })
    return () => {
      disposed = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [current, retry, session])

  const retryLoad = () => {
    setThumbnail(null)
    setError(false)
    setRetry((value) => value + 1)
  }
  return { manifest, ref, thumbnail, error, migrationError, retryLoad }
}

export { useGalleryPersonal }
export type { PersonalRef }
