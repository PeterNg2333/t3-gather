import type * as z from 'zod/mini'
import type { CollectionDocs, CollectionName, CollectionRef } from '@/kernel/ports/data.port.ts'
import {
  ConversationDocSchema,
  MessageDocSchema,
  UserStateDocSchema,
} from '@/shared/data/conversation.dto.ts'
import {
  GameRoomDocSchema,
  GameRoomPartDocSchema,
  InvitationDocSchema,
} from '@/shared/data/game.dto.ts'
import { MemberDocSchema } from '@/shared/data/member.dto.ts'
import { SceneObjectDocSchema } from '@/shared/data/scene-object.dto.ts'
import { SkillDocSchema } from '@/shared/lobby/skill/skill-spec.dto.ts'
import { AssetLibraryDocSchema } from '@/shared/data/asset-library.dto.ts'
import { ObjectPresetBindingSchema } from '@/shared/lobby/object-interaction.dto.ts'

type CollectionSchemas = { [TName in CollectionName]: z.ZodMiniType<CollectionDocs[TName]> }

const COLLECTION_SCHEMAS: CollectionSchemas = {
  members: MemberDocSchema,
  assetLibraries: AssetLibraryDocSchema,
  sceneObjects: SceneObjectDocSchema,
  objectPresetBindings: ObjectPresetBindingSchema,
  conversations: ConversationDocSchema,
  messages: MessageDocSchema,
  userState: UserStateDocSchema,
  gameRooms: GameRoomDocSchema,
  parts: GameRoomPartDocSchema,
  invitations: InvitationDocSchema,
  skills: SkillDocSchema,
}

const COLLECTION_PARENTS: Partial<Record<CollectionName, CollectionName>> = {
  messages: 'conversations',
  parts: 'gameRooms',
}

const collectionSegments = (ref: CollectionRef): [string, ...string[]] => {
  const parent = COLLECTION_PARENTS[ref.collection]
  return parent && 'parentId' in ref ? [parent, ref.parentId, ref.collection] : [ref.collection]
}

const schemaFor = <TName extends CollectionName>(
  ref: CollectionRef<TName>,
): z.ZodMiniType<CollectionDocs[TName]> => COLLECTION_SCHEMAS[ref.collection as TName]

export { collectionSegments, schemaFor }
