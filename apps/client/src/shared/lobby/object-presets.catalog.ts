import {
  validateBindingGeometry,
  ObjectPresetBindingSchema,
  validateObjectPreset,
  type BindingGeometry,
  type ObjectPreset,
  type ObjectPresetBinding,
} from './object-interaction.dto.ts'
import type { LobbyObject } from './layout.dto.ts'

const REGISTERED_INTERFACES = new Set(['computer'])

const PRESETS = [
  {
    schemaVersion: 1,
    presetId: 'seat',
    versionId: 'v1',
    footprint: { w: 1, h: 1 },
    hitArea: { x: 0, y: 0, w: 1, h: 1 },
    collisionArea: { x: 0, y: 0, w: 1, h: 1 },
    anchors: [
      {
        anchorId: 'sit',
        approachTile: { x: 0, y: 0 },
        posePoint: { x: 0.5, y: 0.5 },
        facing: 'up',
      },
    ],
    phases: [
      { kind: 'reach', phaseId: 'approach', actionId: 'walk' },
      { kind: 'timed', phaseId: 'sit', actionId: 'sit', durationMs: 250 },
      { kind: 'held', phaseId: 'seated', actionId: 'sit' },
      { kind: 'exit', phaseId: 'exit' },
    ],
  },
  {
    schemaVersion: 1,
    presetId: 'computer',
    versionId: 'v1',
    footprint: { w: 1, h: 1 },
    hitArea: { x: 0, y: 0, w: 1, h: 1 },
    collisionArea: { x: 0, y: 0, w: 1, h: 1 },
    anchors: [
      {
        anchorId: 'work',
        approachTile: { x: 0, y: 0 },
        posePoint: { x: 0.5, y: 0.5 },
        facing: 'up',
      },
    ],
    phases: [
      { kind: 'reach', phaseId: 'approach', actionId: 'walk' },
      { kind: 'timed', phaseId: 'sit', actionId: 'sit', durationMs: 250 },
      { kind: 'held', phaseId: 'typing', actionId: 'typing', interfaceId: 'computer' },
      { kind: 'exit', phaseId: 'exit' },
    ],
  },
] satisfies ObjectPreset[]

for (const preset of PRESETS) {
  const problems = validateObjectPreset(preset, REGISTERED_INTERFACES)
  if (problems.length) throw new Error(`Invalid registered object preset: ${problems.join(', ')}`)
}

const registeredPreset = (binding: ObjectPresetBinding): ObjectPreset | null =>
  PRESETS.find(
    (preset) => preset.presetId === binding.presetId && preset.versionId === binding.versionId,
  ) ?? null

const bindingGeometry = (binding: ObjectPresetBinding): BindingGeometry | null => {
  const preset = registeredPreset(binding)
  const anchor = preset?.anchors[0]
  if (!preset || !anchor) return null
  return (
    binding.geometry ?? {
      hitArea: preset.hitArea,
      collisionArea: { x: 0, y: 0, w: 0, h: 0 },
      approachTile: anchor.approachTile,
      posePoint: anchor.posePoint,
      facing: anchor.facing,
    }
  )
}

const collisionBlocksTile = (area: BindingGeometry['collisionArea']): boolean =>
  area.w > 0 &&
  area.h > 0 &&
  area.x <= 0.5 &&
  area.x + area.w >= 0.5 &&
  area.y <= 0.5 &&
  area.y + area.h >= 0.5

const bindingMatchesObject = (
  binding: ObjectPresetBinding,
  object: LobbyObject,
  skinId: string,
): boolean =>
  ObjectPresetBindingSchema.safeParse(binding).success &&
  (!binding.geometry || validateBindingGeometry(binding.geometry).length === 0) &&
  binding.skinId === skinId &&
  binding.objectId === object.id &&
  binding.footprint.w === object.w &&
  binding.footprint.h === object.h &&
  registeredPreset(binding)?.footprint.w === object.w &&
  registeredPreset(binding)?.footprint.h === object.h &&
  (object.asset === binding.expectedTemplate ||
    (object.asset === 'chair' && binding.expectedTemplate === 'seat'))

export {
  PRESETS,
  REGISTERED_INTERFACES,
  bindingGeometry,
  bindingMatchesObject,
  collisionBlocksTile,
  registeredPreset,
}
