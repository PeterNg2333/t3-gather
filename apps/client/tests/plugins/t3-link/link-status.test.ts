import { describe, expect, test, vi } from 'vitest'
import { createKernel } from '@/kernel/sdk.ts'
import { linkReason } from '@/plugins/t3-link/activity.helper.ts'
import t3LinkPlugin from '@/plugins/t3-link/plugin.ts'

describe('linkReason', () => {
  test.each([
    ['idle', 'ok'],
    ['active', 'ok'],
    ['approval', 'approval'],
    ['off', 'off'],
    ['connecting', 'unavailable'],
    ['unavailable', 'unavailable'],
  ] as const)('maps %s to %s', (status, reason) => {
    expect(linkReason(status)).toBe(reason)
  })
})

describe('t3-link plugin status event', () => {
  test('answers a status request with the current not-linked state', () => {
    const kernel = createKernel({ initialSkinId: 'default' })
    const received = vi.fn()
    kernel.events.on('t3:link-status', received)
    kernel.host.boot([t3LinkPlugin])
    kernel.events.emit('t3:link-status-request', {})
    expect(kernel.host.getState().failed).toEqual([])
    expect(received).toHaveBeenLastCalledWith({ ready: false, reason: 'off' })
    kernel.dispose()
  })

  test('stops answering after the plugin is disposed', () => {
    const kernel = createKernel({ initialSkinId: 'default' })
    const received = vi.fn()
    kernel.host.boot([t3LinkPlugin])
    kernel.host.dispose()
    kernel.events.on('t3:link-status', received)
    kernel.events.emit('t3:link-status-request', {})
    expect(received).not.toHaveBeenCalled()
    kernel.dispose()
  })
})
