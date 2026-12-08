import * as z from 'zod/mini'
import { DATA_VALUES } from '@/shared/constants.ts'
import { EpochMsSchema, UidSchema } from '@/shared/data/common.dto.ts'

const ConversationDocSchema = z.object({
  type: z.enum(DATA_VALUES.conversationTypes),
  title: z.optional(z.string()),
  participantIds: z.array(UidSchema),
  lastMessageText: z.string().check(z.maxLength(DATA_VALUES.messageMaxLength)),
  lastMessageAt: z.nullable(EpochMsSchema),
  lastSenderId: z.optional(UidSchema),
})

const MessageDocSchema = z.object({
  senderId: UidSchema,
  body: z.string().check(z.minLength(1), z.maxLength(DATA_VALUES.messageMaxLength)),
  createdAt: EpochMsSchema,
})

const UpdateLogReadSchema = z.object({
  releaseId: z.string().check(z.minLength(1), z.maxLength(100)),
  revision: z.int().check(z.gte(1), z.lte(1_000_000)),
})

const UserStateDocSchema = z.object({
  readCursors: z.record(z.string(), EpochMsSchema),
  updateLogRead: z.optional(UpdateLogReadSchema),
})

type ConversationDoc = z.infer<typeof ConversationDocSchema>
type MessageDoc = z.infer<typeof MessageDocSchema>
type UserStateDoc = z.infer<typeof UserStateDocSchema>

export { ConversationDocSchema, MessageDocSchema, UpdateLogReadSchema, UserStateDocSchema }
export type { ConversationDoc, MessageDoc, UserStateDoc }
