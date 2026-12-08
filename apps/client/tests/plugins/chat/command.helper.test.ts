import { describe, expect, test } from 'vitest'
import { commandHints, parseCommand } from '@/plugins/chat/command.helper.ts'

describe('parseCommand', () => {
  test('parses /ai and /skill with a trimmed prompt, case-insensitively', () => {
    expect(parseCommand('/ai fireworks')).toEqual({
      status: 'ok',
      command: { kind: 'ai', prompt: 'fireworks' },
    })
    expect(parseCommand('   /SKILL   golden cards \n')).toEqual({
      status: 'ok',
      command: { kind: 'skill', prompt: 'golden cards' },
    })
  })

  test('keeps multi-line prompts', () => {
    expect(parseCommand('/ai line one\nline two')).toEqual({
      status: 'ok',
      command: { kind: 'ai', prompt: 'line one\nline two' },
    })
  })

  test('reports empty prompts for a bare command or whitespace', () => {
    expect(parseCommand('/ai')).toEqual({ status: 'empty', kind: 'ai' })
    expect(parseCommand('/skill    ')).toEqual({ status: 'empty', kind: 'skill' })
  })

  test('accepts 280 characters and rejects 281', () => {
    expect(parseCommand(`/ai ${'a'.repeat(280)}`).status).toBe('ok')
    expect(parseCommand(`/ai ${'a'.repeat(281)}`)).toEqual({ status: 'tooLong', kind: 'ai' })
  })

  test.each(['hello', '/aix fireworks', '/airplane', '/skills x', '//ai x', 'say /ai x', '/'])(
    'leaves %j as ordinary chat text',
    (text) => {
      expect(parseCommand(text)).toEqual({ status: 'none' })
    },
  )
})

describe('commandHints', () => {
  test('suggests commands while the first word is still being typed', () => {
    expect(commandHints('/').map((hint) => hint.name)).toEqual(['ai', 'skill'])
    expect(commandHints('/s').map((hint) => hint.name)).toEqual(['skill'])
    expect(commandHints('/ai').map((hint) => hint.name)).toEqual(['ai'])
  })

  test('shows nothing once a prompt starts or for unknown text', () => {
    expect(commandHints('/ai x')).toEqual([])
    expect(commandHints('/zzz')).toEqual([])
    expect(commandHints('hello')).toEqual([])
  })
})
