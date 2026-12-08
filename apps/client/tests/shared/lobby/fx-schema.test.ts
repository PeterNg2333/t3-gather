import * as z from 'zod/mini'
import { expect, test } from 'vitest'
import { EffectSpecSchema } from '@/shared/lobby/fx-spec.dto.ts'
import schemaFile from '../../../../t3-link/schemas/effect-spec.v1.json?raw'

test('the helper JSON Schema file matches the zod EffectSpec schema', () => {
  expect(JSON.parse(schemaFile)).toEqual(
    JSON.parse(JSON.stringify(z.toJSONSchema(EffectSpecSchema))),
  )
})
