import * as z from 'zod/mini'
import { DATA_VALUES } from '@/shared/constants.ts'
import { formatSchemaProblems } from '@/shared/helpers/index.ts'
import { SCENE_TEMPLATES } from '@/shared/data/scene-object.dto.ts'

const IdSchema = z.string().check(z.regex(/^[A-Za-z0-9-]{1,100}$/))
const TileCoordinateSchema = z.number().check(z.refine(Number.isFinite), z.gte(0), z.lte(4))
const RelativeRectSchema = z.strictObject({
  x: TileCoordinateSchema,
  y: TileCoordinateSchema,
  w: z.number().check(z.refine(Number.isFinite), z.gt(0), z.lte(4)),
  h: z.number().check(z.refine(Number.isFinite), z.gt(0), z.lte(4)),
})
const FootprintSchema = z.strictObject({
  w: z.int().check(z.gte(1), z.lte(4)),
  h: z.int().check(z.gte(1), z.lte(4)),
})
const UnitCoordinateSchema = z.number().check(z.refine(Number.isFinite), z.gte(0), z.lte(1))
const UnitRectSchema = z.strictObject({
  x: UnitCoordinateSchema,
  y: UnitCoordinateSchema,
  w: UnitCoordinateSchema,
  h: UnitCoordinateSchema,
})
const BindingGeometrySchema = z.strictObject({
  hitArea: UnitRectSchema,
  collisionArea: UnitRectSchema,
  approachTile: z.strictObject({
    x: z.int().check(z.gte(-1), z.lte(1)),
    y: z.int().check(z.gte(-1), z.lte(1)),
  }),
  posePoint: z.strictObject({ x: UnitCoordinateSchema, y: UnitCoordinateSchema }),
  facing: z.enum(DATA_VALUES.facings),
})
const AnchorSchema = z.strictObject({
  anchorId: IdSchema,
  approachTile: z.strictObject({
    x: z.int().check(z.gte(-4), z.lte(4)),
    y: z.int().check(z.gte(-4), z.lte(4)),
  }),
  posePoint: z.strictObject({ x: TileCoordinateSchema, y: TileCoordinateSchema }),
  facing: z.enum(DATA_VALUES.facings),
})
const PhaseIdSchema = z.string().check(z.regex(/^[a-z][a-z0-9-]{0,31}$/))
const ActionIdSchema = z.enum(['idle', 'walk', 'run', 'sit', 'typing'])
const PhaseSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('reach'),
    phaseId: PhaseIdSchema,
    actionId: z.optional(ActionIdSchema),
  }),
  z.strictObject({
    kind: z.literal('timed'),
    phaseId: PhaseIdSchema,
    actionId: z.optional(ActionIdSchema),
    durationMs: z.int().check(z.gte(1), z.lte(10_000)),
  }),
  z.strictObject({
    kind: z.literal('held'),
    phaseId: PhaseIdSchema,
    actionId: z.optional(ActionIdSchema),
    interfaceId: z.optional(IdSchema),
  }),
  z.strictObject({ kind: z.literal('exit'), phaseId: PhaseIdSchema }),
])

const ObjectPresetSchema = z.strictObject({
  schemaVersion: z.literal(1),
  presetId: IdSchema,
  versionId: IdSchema,
  footprint: FootprintSchema,
  hitArea: RelativeRectSchema,
  collisionArea: RelativeRectSchema,
  anchors: z.array(AnchorSchema).check(z.minLength(1), z.maxLength(8)),
  phases: z.array(PhaseSchema).check(z.minLength(2), z.maxLength(16)),
})
const ObjectPresetBindingSchema = z.strictObject({
  skinId: IdSchema,
  objectId: IdSchema,
  presetId: IdSchema,
  versionId: IdSchema,
  expectedTemplate: z.enum(SCENE_TEMPLATES),
  footprint: FootprintSchema,
  geometry: z.optional(BindingGeometrySchema),
})
const InteractionSessionSchema = z.strictObject({
  sessionId: IdSchema,
  actorUid: IdSchema,
  objectId: IdSchema,
  anchorId: IdSchema,
  presetId: IdSchema,
  versionId: IdSchema,
  phaseId: PhaseIdSchema,
  phaseRevision: z.int().check(z.gte(0)),
  phaseStartedAt: z.int().check(z.gte(0)),
  leaseExpiresAt: z.int().check(z.gte(0)),
})

type ObjectPreset = z.infer<typeof ObjectPresetSchema>
type ObjectPresetBinding = z.infer<typeof ObjectPresetBindingSchema>
type BindingGeometry = z.infer<typeof BindingGeometrySchema>
type InteractionSession = z.infer<typeof InteractionSessionSchema>

const validateObjectPreset = (
  input: unknown,
  registeredInterfaces: ReadonlySet<string>,
): string[] => {
  const parsed = ObjectPresetSchema.safeParse(input)
  if (!parsed.success) return formatSchemaProblems(ObjectPresetSchema, input, 'objectPreset')
  const preset = parsed.data
  const problems: string[] = []
  if (new Set(preset.anchors.map((anchor) => anchor.anchorId)).size !== preset.anchors.length)
    problems.push('objectPreset.anchors: duplicate anchorId')
  if (new Set(preset.phases.map((phase) => phase.phaseId)).size !== preset.phases.length)
    problems.push('objectPreset.phases: duplicate phaseId')
  if (preset.phases[0]?.kind !== 'reach')
    problems.push('objectPreset.phases: first phase must be reach')
  if (preset.phases.at(-1)?.kind !== 'exit')
    problems.push('objectPreset.phases: last phase must be exit')
  preset.anchors.forEach((anchor, index) => {
    if (anchor.posePoint.x > preset.footprint.w || anchor.posePoint.y > preset.footprint.h)
      problems.push(`objectPreset.anchors.${index}.posePoint: outside footprint`)
  })
  for (const area of ['hitArea', 'collisionArea'] as const) {
    const rect = preset[area]
    if (rect.x + rect.w > preset.footprint.w || rect.y + rect.h > preset.footprint.h)
      problems.push(`objectPreset.${area}: outside footprint`)
  }
  preset.phases.forEach((phase, index) => {
    if (phase.kind === 'held' && phase.interfaceId && !registeredInterfaces.has(phase.interfaceId))
      problems.push(`objectPreset.phases.${index}.interfaceId: unregistered interface`)
  })
  return problems
}

const validateInteractionSession = (input: unknown): string[] => {
  const parsed = InteractionSessionSchema.safeParse(input)
  if (!parsed.success)
    return formatSchemaProblems(InteractionSessionSchema, input, 'interactionSession')
  return parsed.data.leaseExpiresAt > parsed.data.phaseStartedAt
    ? []
    : ['interactionSession.leaseExpiresAt: must follow phaseStartedAt']
}

const validateBindingGeometry = (geometry: BindingGeometry): string[] => {
  const problems: string[] = []
  for (const area of ['hitArea', 'collisionArea'] as const) {
    const rect = geometry[area]
    if (rect.x + rect.w > 1 || rect.y + rect.h > 1)
      problems.push(`${area} must stay inside the object tile.`)
    if (area === 'hitArea' && (rect.w === 0 || rect.h === 0))
      problems.push('Hit area must have a positive width and height.')
    if (area === 'collisionArea' && (rect.w === 0) !== (rect.h === 0))
      problems.push('Collision area must have both dimensions or neither.')
  }
  return problems
}

export {
  InteractionSessionSchema,
  ObjectPresetBindingSchema,
  ObjectPresetSchema,
  validateInteractionSession,
  validateObjectPreset,
  validateBindingGeometry,
}
export type { ObjectPreset, ObjectPresetBinding, BindingGeometry, InteractionSession }
