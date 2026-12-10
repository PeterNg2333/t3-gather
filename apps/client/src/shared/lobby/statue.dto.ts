import * as z from 'zod/mini'
import { isUploadedImage } from '@/shared/assets/upload.helper.ts'

const LobbyStatueSchema = z.strictObject({
  displayName: z.string().check(
    z.minLength(1),
    z.maxLength(32),
    z.refine((name) => name.trim().length > 0),
  ),
  role: z.enum(['Contributor', 'Builder']),
  avatar: z.strictObject({
    presetId: z.string().check(z.regex(/^[a-z][a-z0-9-]{0,63}$/)),
    imageUrl: z.optional(
      z
        .string()
        .check(
          z.refine((url) => isUploadedImage(url) || /^\/(?!\/)[^\s?#]+\.(png|webp)$/i.test(url)),
        ),
    ),
  }),
})

type LobbyStatue = z.infer<typeof LobbyStatueSchema>

export { LobbyStatueSchema }
export type { LobbyStatue }
