import { useEffect, useState } from 'react'
import { migrateLegacyAppearance, type SessionPort } from '@/kernel/sdk.ts'
import type { AppearanceManifest, AppearanceRef } from '@/shared/assets/appearance-package.dto.ts'

type PersonalRef = Extract<AppearanceRef, { source: 'personal' }>

interface PersonalItem {
  key: string
  ref: PersonalRef
  manifest: AppearanceManifest
  thumbnail: string | null
  error: boolean
}

const personalKey = (ref: PersonalRef): string =>
  `personal/${ref.ownerUid}/${ref.packageId}/${ref.versionId}`

const useGalleryPersonal = (session: SessionPort) => {
  const [items, setItems] = useState<readonly PersonalItem[]>([])
  const [retry, setRetry] = useState(0)
  const [migrationError, setMigrationError] = useState('')
  const current = session.me.appearanceRef

  useEffect(() => {
    const service = session.personalAppearance
    if (!service) return
    let disposed = false
    const objectUrls: string[] = []
    const selected =
      current?.source === 'personal'
        ? service
            .manifest(current)
            .then((manifest) => (manifest ? { ref: current, manifest } : null))
        : Promise.resolve(null)
    void selected
      .then((entry) => {
        if (entry && !disposed)
          setItems([{ key: personalKey(entry.ref), ...entry, thumbnail: null, error: false }])
      })
      .catch(() => undefined)
    const load = async () => {
      try {
        await migrateLegacyAppearance(session)
        if (!disposed) setMigrationError('')
      } catch (cause) {
        if (!disposed)
          setMigrationError(
            cause instanceof Error
              ? cause.message
              : 'An original appearance could not be migrated.',
          )
      }
      if (disposed) return
      const [active, imports, selectedEntry] = await Promise.all([
        service.active(),
        service.imports(),
        selected,
      ])
      if (disposed) return
      const entries = [selectedEntry, active, ...imports].filter(
        (entry): entry is { ref: PersonalRef; manifest: AppearanceManifest } => entry !== null,
      )
      const unique = entries.filter(
        (entry, index) =>
          entries.findIndex((other) => personalKey(other.ref) === personalKey(entry.ref)) === index,
      )
      const currentKey = current?.source === 'personal' ? personalKey(current) : null
      unique.sort(
        (left, right) =>
          Number(personalKey(right.ref) === currentKey) -
          Number(personalKey(left.ref) === currentKey),
      )
      setItems(
        unique.map((entry) => ({
          key: personalKey(entry.ref),
          ...entry,
          thumbnail: null,
          error: false,
        })),
      )
      for (const entry of unique) {
        let thumbnail: string | null = null
        try {
          const image = await service.payload(entry.ref, entry.manifest.thumbnailId, 'gallery')
          if (disposed) return
          if (image) {
            thumbnail = URL.createObjectURL(image)
            objectUrls.push(thumbnail)
          }
        } catch {
          thumbnail = null
        }
        if (!disposed)
          setItems((latest) =>
            latest.map((item) =>
              item.key === personalKey(entry.ref)
                ? { ...item, thumbnail, error: thumbnail === null }
                : item,
            ),
          )
      }
    }
    void load().catch(() => {
      if (!disposed) setItems([])
    })
    return () => {
      disposed = true
      for (const url of objectUrls) URL.revokeObjectURL(url)
    }
  }, [current, retry, session])

  const retryLoad = () => {
    setItems([])
    setRetry((value) => value + 1)
  }
  return { items, migrationError, retryLoad }
}

export { personalKey, useGalleryPersonal }
export type { PersonalItem, PersonalRef }
