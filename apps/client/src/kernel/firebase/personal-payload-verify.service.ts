import {
  APPEARANCE_LIMITS,
  type AppearanceManifest,
} from '@/shared/assets/appearance-package.dto.ts'
import { ContentQueue } from '@/kernel/host/content-queue.service.ts'
import type { ContentKind, ContentPriority } from '@/kernel/ports/content.port.ts'
import { runPersonalDecode } from '@/shared/assets/personal-decode-gate.ts'

type DeclaredPayload = AppearanceManifest['payloads'][number]

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10]

class PersonalPayloadVerifier {
  private readonly queue = new ContentQueue<Blob>(1)

  kind(
    declared: DeclaredPayload,
    key: string,
    priority: ContentPriority = 'visible',
  ): ContentKind<Blob> {
    return {
      name: 'appearance-payload',
      maxBytes: APPEARANCE_LIMITS.payloadBytes,
      encode: (blob) => blob,
      decode: async (blob) => {
        const typed = blob.type === declared.mime ? blob : new Blob([blob], { type: declared.mime })
        return (await this.verify(typed, declared, key, priority)) ? typed : null
      },
    }
  }

  verify(
    blob: Blob,
    declared: DeclaredPayload,
    key: string,
    priority: ContentPriority = 'visible',
  ): Promise<boolean> {
    return this.queue
      .load(key, priority, async () => {
        if (
          blob.size !== declared.byteLength ||
          blob.type !== declared.mime ||
          (await this.hash(blob)) !== declared.sha256
        )
          return null
        const header = new Uint8Array(await blob.slice(0, 12).arrayBuffer())
        const format =
          declared.mime === 'image/png'
            ? header.length >= 8 && PNG_SIGNATURE.every((byte, index) => header[index] === byte)
            : header.length >= 12 &&
              String.fromCharCode(...header.slice(0, 4)) === 'RIFF' &&
              String.fromCharCode(...header.slice(8, 12)) === 'WEBP'
        if (!format) return null
        if (typeof createImageBitmap !== 'function') return blob
        const decoded = await runPersonalDecode(async () => {
          const bitmap = await createImageBitmap(blob)
          const matches =
            bitmap.width === declared.width &&
            bitmap.height === declared.height &&
            bitmap.width <= APPEARANCE_LIMITS.atlasSide &&
            bitmap.height <= APPEARANCE_LIMITS.atlasSide &&
            bitmap.width * bitmap.height * 4 <= APPEARANCE_LIMITS.atlasRgbaBytes
          bitmap.close()
          return matches
        })
        return decoded ? blob : null
      })
      .then((result) => result !== null)
  }

  async hash(blob: Blob): Promise<string> {
    const hash = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
    return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
  }
}

export { PersonalPayloadVerifier }
export type { DeclaredPayload }
