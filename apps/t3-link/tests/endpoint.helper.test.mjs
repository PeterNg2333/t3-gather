import assert from 'node:assert/strict'
import { test } from 'node:test'
import { activityOf, readMcpEndpoint } from '#endpoint'

test('MCP endpoints accept exact loopback /mcp URLs only', () => {
  assert.throws(() => readMcpEndpoint(), /NOT_CONFIGURED/)
  assert.equal(readMcpEndpoint('https://localhost:9001/mcp').hostname, 'localhost')
  assert.equal(readMcpEndpoint('http://[::1]:9001/mcp').hostname, '[::1]')
  for (const endpoint of [
    'https://example.com/mcp',
    'file:///mcp',
    'http://127.0.0.1:3773/mcp/other',
    'http://user:password@127.0.0.1/mcp',
    'http://127.0.0.1/mcp?token=secret',
  ]) {
    assert.throws(() => readMcpEndpoint(endpoint))
  }
})

test('activity comes from active provider statuses, never from an open idle thread', () => {
  assert.equal(
    activityOf({
      structuredContent: {
        threads: [{ status: 'idle' }, { status: 'waiting' }, { status: 'queued' }],
      },
    }),
    false,
  )
  assert.equal(
    activityOf({
      structuredContent: { threads: [{ status: 'running', title: 'Private thread' }] },
    }),
    true,
  )
  assert.equal(
    activityOf({
      content: [{ type: 'text', text: JSON.stringify({ threads: [{ status: 'starting' }] }) }],
    }),
    true,
  )
  assert.throws(() => activityOf({ isError: true, structuredContent: { threads: [] } }))
  assert.throws(() => activityOf({ content: [{ type: 'text', text: 'bad json' }] }))
})
