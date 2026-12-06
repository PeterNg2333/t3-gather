import { expect, test, vi } from 'vitest'
import { createUpdateService } from '@/plugins/auto-update/update.service.ts'

test('reports a new build without treating cached same-build or failed requests as updates', async () => {
  const readVersion = vi
    .fn()
    .mockResolvedValueOnce({ id: 'build-1' })
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({ id: 'build-2' })
  const service = createUpdateService({ currentId: 'build-1', readVersion })
  await service.check()
  expect(service.get()).toBeNull()
  await service.check()
  expect(service.get()).toBeNull()
  await service.check()
  expect(service.get()).toBe('build-2')
})

test('ignores invalid responses and in-flight responses after disposal', async () => {
  const invalid = createUpdateService({
    currentId: 'a',
    readVersion: async () => ({ id: '../wrong' }),
  })
  await invalid.check()
  expect(invalid.get()).toBeNull()
  let reply!: (value: unknown) => void
  const service = createUpdateService({
    currentId: 'a',
    readVersion: () =>
      new Promise((resolve) => {
        reply = resolve
      }),
  })
  const pending = service.check()
  service.dispose()
  reply({ id: 'b' })
  await pending
  expect(service.get()).toBeNull()
})
