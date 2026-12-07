import { describe, expect, test } from 'vitest'
import { createKernel } from '@/kernel/sdk.ts'
import chatPlugin from '@/plugins/chat/plugin.ts'

const bootChat = () => {
  const kernel = createKernel({ initialSkinId: 'default' })
  kernel.host.boot([chatPlugin])
  return kernel
}

describe('chat plugin', () => {
  test('registers a labelled Chat sidebar entry with an unread badge', () => {
    const { host } = bootChat()
    const [entry] = host.getState().slots.sidebar
    expect(host.getState().failed).toEqual([])
    expect(entry).toMatchObject({ id: 'chat', pluginId: 'chat', label: 'Chat' })
    expect(entry?.icon).toBeDefined()
    expect(entry?.badge?.get()).toBe(0)
    expect(entry && 'Component' in entry).toBe(true)
  })

  test('direct messages use the persistent composer without opening another panel', () => {
    const { host, events } = bootChat()
    events.emit('chat:open-dm', { uid: 'bob' })
    expect(host.getState().sidebar).toBeNull()
    expect(host.getState().slots.composer).toHaveLength(1)
    events.emit('chat:open-dm', { uid: 'bob' })
    expect(host.getState().sidebar).toBeNull()
  })

  test('tearing the plugin down removes its sidebar entry', () => {
    const kernel = bootChat()
    kernel.dispose()
    expect(kernel.host.getState().slots.sidebar).toEqual([])
  })
})
