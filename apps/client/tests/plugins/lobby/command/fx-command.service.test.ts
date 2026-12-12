import { describe, expect, test, vi } from 'vitest'
import { createEventBus, type KernelEvents as BusEvents, type SessionPort } from '@/kernel/sdk.ts'
import { FxCommandService } from '@/plugins/lobby/command/fx-command.service.ts'
import { skillOf } from '@tests/shared/lobby/skill/skill.fixture.ts'
import type { EffectQuota } from '@/shared/lobby/fx/fx-quota.helper.ts'
import type { EffectSpec } from '@/shared/lobby/fx/fx.types.ts'
import type { KernelEvents } from '@/shared/types.ts'

type Status = KernelEvents['fx:command-status']
type Request = KernelEvents['generate:request']

const layer = {
  piece: 'pillar',
  anchor: 'caster',
  depth: 'body',
  motion: 'rise',
  motif: 'none',
  sprite: 'none',
  color: 'primary',
  blend: 'add',
  scale: 1,
  count: 1,
  startMs: 0,
  durationMs: 1000,
  spin: 0,
}
const valid = {
  v: 1,
  kind: 'effect',
  name: 'Snow Waltz',
  palette: { primary: '#ffffff', secondary: '#99ccff', glow: '#ffffff', gradient: 'none' },
  durationMs: 8000,
  shake: 0,
  flash: 0,
  layers: [layer],
}

const NOW = 1_700_000_000_000

const setup = (
  play = vi.fn<(spec: EffectSpec) => boolean>(() => true),
  quota: EffectQuota | null = null,
  skills: ConstructorParameters<typeof FxCommandService>[3] = null,
  saved: ConstructorParameters<typeof FxCommandService>[4] = null,
) => {
  const publish = vi.fn(async () => true)
  const preview = vi.fn(() => true)
  const presence = {
    now: () => NOW,
    publishEffect: publish,
    watchEffectQuota: (receive: (value: EffectQuota | null) => void) => {
      receive(quota)
      return () => {}
    },
  }
  const kernel = {
    events: createEventBus<BusEvents>(),
    session: {
      get: () => ({ me: { uid: 'alice' }, presence }) as unknown as SessionPort,
      subscribe: () => () => {},
    },
  }
  const requests: Request[] = []
  const statuses: Status[] = []
  const cancels: string[] = []
  kernel.events.on('generate:request', (request) => requests.push(request))
  kernel.events.on('generate:cancel', ({ id }) => cancels.push(id))
  kernel.events.on('fx:command-status', (status) => statuses.push(status))
  const service = new FxCommandService(
    kernel,
    { playEffect: play, previewSkill: preview, selfPosition: () => ({ x: 4, y: 5 }) },
    { get: () => ({ reduceFlashing: false }) },
    skills,
    saved,
  )
  const reply = (
    id: string,
    rest: { payload?: unknown; error?: KernelEvents['generate:reply']['error'] },
  ) => kernel.events.emit('generate:reply', { id, kind: 'effect', ...rest })
  const start = (id = 'cmd-0001-aaaa') =>
    kernel.events.emit('fx:command', { id, kind: 'effect', prompt: 'snow' })
  return { kernel, service, requests, statuses, cancels, reply, start, play, preview, publish }
}

const phases = (statuses: Status[]) => statuses.map((status) => status.phase)

describe('FxCommandService', () => {
  test('a valid reply plays the effect once and reports success', async () => {
    const { requests, statuses, reply, start, play } = setup()
    start()
    expect(requests).toEqual([{ id: 'cmd-0001-aaaa', kind: 'effect', prompt: 'snow', attempt: 1 }])
    reply('cmd-0001-aaaa', { payload: valid })
    await vi.waitFor(() => expect(phases(statuses)).toEqual(['generating', 'done']))
    expect(play).toHaveBeenCalledTimes(1)
    expect(play.mock.calls[0]![0].name).toBe('Snow Waltz')
    expect(statuses[1]!.message).toContain('Snow Waltz')
    expect(statuses[1]!.message).toContain('8 s')
  })

  test('a valid reply is shared with everyone using the cast position and quota', async () => {
    const quota = { t: NOW - 120_000, d: Math.floor(NOW / 86_400_000), c: 3 }
    const { statuses, reply, start, publish } = setup(undefined, quota)
    start()
    reply('cmd-0001-aaaa', { payload: valid })
    await vi.waitFor(() => expect(phases(statuses)).toEqual(['generating', 'done']))
    expect(publish).toHaveBeenCalledWith(
      expect.objectContaining({
        x: 4,
        y: 5,
        clearAfterMs: 8500,
        spec: expect.objectContaining({ name: 'Snow Waltz' }),
      }),
      quota,
    )
    expect(statuses[1]!.message).toContain('for everyone')
  })

  test('a failed share still reports an error after the local play', async () => {
    const { statuses, reply, start, publish } = setup()
    publish.mockRejectedValueOnce(new Error('PERMISSION_DENIED'))
    start()
    reply('cmd-0001-aaaa', { payload: valid })
    await vi.waitFor(() => expect(phases(statuses).at(-1)).toBe('error'))
    expect(statuses.at(-1)!.message).toContain('could not be shared')
  })

  test('the cooldown blocks a new request and announces the remaining time', () => {
    const quota = { t: NOW - 20_000, d: Math.floor(NOW / 86_400_000), c: 1 }
    const { kernel, requests, statuses, start } = setup(undefined, quota)
    const seen: KernelEvents['fx:cooldowns'][] = []
    kernel.events.on('fx:cooldowns', (event) => seen.push(event))
    kernel.events.emit('fx:cooldowns-request', {})
    expect(seen.at(-1)).toEqual({
      effect: { reason: 'cooldown', readyInMs: 40_000 },
      skill: null,
    })
    start()
    expect(requests).toHaveLength(0)
    expect(statuses.at(-1)).toMatchObject({ phase: 'error' })
    expect(statuses.at(-1)!.message).toContain('60 second')
  })

  test('the daily limit blocks a new request until the next UTC day', () => {
    const quota = { t: NOW - 120_000, d: Math.floor(NOW / 86_400_000), c: 20 }
    const { kernel, requests, statuses, start } = setup(undefined, quota)
    const seen: KernelEvents['fx:cooldowns'][] = []
    kernel.events.on('fx:cooldowns', (event) => seen.push(event))
    kernel.events.emit('fx:cooldowns-request', {})
    expect(seen.at(-1)!.effect?.reason).toBe('daily')
    start()
    expect(requests).toHaveLength(0)
    expect(statuses.at(-1)!.message).toContain('00:00 UTC')
  })

  test('an invalid first reply retries once with repair hints, then plays', async () => {
    const { requests, statuses, reply, start, play } = setup()
    start()
    reply('cmd-0001-aaaa', { payload: { ...valid, layers: [{ ...layer, piece: 'hologram' }] } })
    await vi.waitFor(() => expect(requests).toHaveLength(2))
    expect(requests[1]).toMatchObject({ id: 'cmd-0001-aaaa-2', attempt: 2 })
    expect(requests[1]!.repairHints).toEqual(['layers.0.piece: not an allowed value'])
    for (const hint of requests[1]!.repairHints!) expect(hint).not.toContain('hologram')
    reply('cmd-0001-aaaa-2', { payload: valid })
    await vi.waitFor(() => expect(phases(statuses)).toEqual(['generating', 'retrying', 'done']))
    expect(play).toHaveBeenCalledTimes(1)
  })

  test('two invalid replies end in an error and never play', async () => {
    const { requests, statuses, reply, start, play } = setup()
    start()
    reply('cmd-0001-aaaa', { payload: { nope: true } })
    await vi.waitFor(() => expect(requests).toHaveLength(2))
    reply('cmd-0001-aaaa-2', { payload: [] })
    await vi.waitFor(() => expect(phases(statuses).at(-1)).toBe('error'))
    expect(requests).toHaveLength(2)
    expect(play).not.toHaveBeenCalled()
  })

  test('a transport error is final and not retried', async () => {
    const { requests, statuses, reply, start } = setup()
    start()
    reply('cmd-0001-aaaa', { error: 'LINK_LOST' })
    await vi.waitFor(() => expect(phases(statuses)).toEqual(['generating', 'error']))
    expect(statuses[1]!.message).toContain('Nothing was played')
    expect(requests).toHaveLength(1)
  })

  test('cancel stops the run, cancels the active request, and ignores a late reply', async () => {
    const { kernel, requests, statuses, cancels, reply, start, play } = setup()
    start()
    kernel.events.emit('fx:command-cancel', { id: 'cmd-0001-aaaa' })
    expect(cancels).toEqual([requests[0]!.id])
    reply('cmd-0001-aaaa', { payload: valid })
    await Promise.resolve()
    expect(play).not.toHaveBeenCalled()
    expect(phases(statuses)).toEqual(['generating'])
    start('cmd-0002-bbbb')
    expect(requests).toHaveLength(2)
  })

  test('cancelling during the retry cancels the second request id', async () => {
    const { kernel, requests, cancels, reply, start } = setup()
    start()
    reply('cmd-0001-aaaa', { payload: {} })
    await vi.waitFor(() => expect(requests).toHaveLength(2))
    kernel.events.emit('fx:command-cancel', { id: 'cmd-0001-aaaa' })
    expect(cancels).toEqual(['cmd-0001-aaaa-2'])
  })

  test('a second command while one runs is refused without a request', () => {
    const { requests, statuses, start } = setup()
    start()
    start('cmd-0002-bbbb')
    expect(requests).toHaveLength(1)
    expect(statuses.at(-1)).toMatchObject({ id: 'cmd-0002-bbbb', phase: 'error' })
  })

  test('a hidden lobby reports an error instead of success', async () => {
    const { statuses, reply, start } = setup(vi.fn(() => false))
    start()
    reply('cmd-0001-aaaa', { payload: valid })
    await vi.waitFor(() => expect(phases(statuses).at(-1)).toBe('error'))
    expect(statuses.at(-1)!.message).toContain('lobby')
  })

  test('cancelling while the share is in flight reports nothing more for that run', async () => {
    const { kernel, statuses, reply, start, publish } = setup()
    const share = Promise.withResolvers<boolean>()
    publish.mockReturnValueOnce(share.promise)
    start()
    reply('cmd-0001-aaaa', { payload: valid })
    await vi.waitFor(() => expect(publish).toHaveBeenCalledTimes(1))
    kernel.events.emit('fx:command-cancel', { id: 'cmd-0001-aaaa' })
    const before = statuses.length
    share.resolve(true)
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(statuses).toHaveLength(before)
  })

  test('a reply with the wrong id is ignored and dispose cancels the run', () => {
    const { service, requests, statuses, cancels, reply, start } = setup()
    start()
    reply('someone-else-1', { payload: valid })
    expect(phases(statuses)).toEqual(['generating'])
    service.dispose()
    expect(cancels).toEqual([requests[0]!.id])
  })
})

describe('FxCommandService skills', () => {
  const skillPayload = skillOf({ damage: 8, cooldownMs: 6725 })
  const skillSetup = (readyInMs = 0, save = vi.fn(async () => {})) => {
    const skills = { readyInMs: () => readyInMs, save, subscribe: () => () => {} }
    const base = setup(undefined, null, skills)
    const startSkill = (id = 'cmd-0001-aaaa') =>
      base.kernel.events.emit('fx:command', { id, kind: 'skill', prompt: 'a lance of fire' })
    const decide = (decision: 'save' | 'reroll' | 'discard', id = 'cmd-0001-aaaa') =>
      base.kernel.events.emit('fx:command-decision', { id, decision })
    const replySkill = (id: string, payload: unknown = skillPayload) =>
      base.kernel.events.emit('generate:reply', { id, kind: 'skill', payload })
    return { ...base, skills, save, startSkill, decide, replySkill }
  }
  const last = (statuses: Status[]) => statuses.at(-1)!

  test('a valid skill is previewed locally and nothing is saved or shared yet', async () => {
    const { statuses, requests, preview, save, publish, startSkill, replySkill } = skillSetup()
    startSkill()
    expect(requests[0]).toMatchObject({ kind: 'skill', prompt: 'a lance of fire', attempt: 1 })
    replySkill('cmd-0001-aaaa')
    await vi.waitFor(() => expect(last(statuses).phase).toBe('preview'))
    expect(last(statuses).preview).toMatchObject({
      name: 'Ember Lance',
      rarity: 'common',
      adjusted: false,
    })
    expect(preview).toHaveBeenCalledTimes(1)
    expect(save).not.toHaveBeenCalled()
    expect(publish).not.toHaveBeenCalled()
  })

  test('an over-powered skill is toned down and marked as adjusted', async () => {
    const { statuses, startSkill, replySkill } = skillSetup()
    startSkill()
    replySkill('cmd-0001-aaaa', skillOf({ damage: 30, hits: 5, cooldownMs: 4000 }))
    await vi.waitFor(() => expect(last(statuses).phase).toBe('preview'))
    expect(last(statuses).preview!.adjusted).toBe(true)
  })

  test('Save stores the previewed skill once and reports success', async () => {
    const { statuses, save, startSkill, replySkill, decide } = skillSetup()
    startSkill()
    replySkill('cmd-0001-aaaa')
    await vi.waitFor(() => expect(last(statuses).phase).toBe('preview'))
    decide('save')
    await vi.waitFor(() => expect(last(statuses).phase).toBe('done'))
    expect(save).toHaveBeenCalledTimes(1)
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ name: 'Ember Lance' }))
    expect(phases(statuses)).toEqual(['generating', 'preview', 'saving', 'done'])
    expect(last(statuses).message).toContain('Saved')
    decide('save')
    await Promise.resolve()
    expect(save).toHaveBeenCalledTimes(1)
  })

  test('Reroll asks T3 again with the same prompt and a new request id', async () => {
    const { statuses, requests, startSkill, replySkill, decide } = skillSetup()
    startSkill()
    replySkill('cmd-0001-aaaa')
    await vi.waitFor(() => expect(last(statuses).phase).toBe('preview'))
    decide('reroll')
    await vi.waitFor(() => expect(requests).toHaveLength(2))
    expect(requests[1]).toMatchObject({
      id: 'cmd-0001-aaaa-r1',
      prompt: 'a lance of fire',
      attempt: 1,
    })
    replySkill('cmd-0001-aaaa-r1', skillOf({ name: 'Second Roll' }))
    await vi.waitFor(() => expect(last(statuses).preview?.name).toBe('Second Roll'))
  })

  test('Discard ends the run without saving and keeps the cooldown untouched', async () => {
    const { statuses, save, startSkill, replySkill, decide } = skillSetup()
    startSkill()
    replySkill('cmd-0001-aaaa')
    await vi.waitFor(() => expect(last(statuses).phase).toBe('preview'))
    decide('discard')
    await vi.waitFor(() => expect(last(statuses).phase).toBe('done'))
    expect(save).not.toHaveBeenCalled()
    expect(last(statuses).message).toContain('did not change')
  })

  test('a rejected save explains that another save happened and allows a new command', async () => {
    const rejected = vi.fn(async () => {
      throw Object.assign(new Error('Missing or insufficient permissions.'), {
        code: 'permission-denied',
      })
    })
    const { statuses, requests, startSkill, replySkill, decide } = skillSetup(0, rejected)
    startSkill()
    replySkill('cmd-0001-aaaa')
    await vi.waitFor(() => expect(last(statuses).phase).toBe('preview'))
    decide('save')
    await vi.waitFor(() => expect(last(statuses).phase).toBe('error'))
    expect(last(statuses).message).toContain('another tab')
    startSkill('cmd-0002-bbbb')
    expect(requests).toHaveLength(2)
  })

  test('the skill cooldown blocks the request before T3 is asked and is announced', () => {
    const { kernel, requests, statuses, startSkill } = skillSetup(420_000)
    const seen: KernelEvents['fx:cooldowns'][] = []
    kernel.events.on('fx:cooldowns', (event) => seen.push(event))
    kernel.events.emit('fx:cooldowns-request', {})
    expect(seen.at(-1)!.skill).toEqual({ readyInMs: 420_000 })
    startSkill()
    expect(requests).toHaveLength(0)
    expect(last(statuses)).toMatchObject({ phase: 'error' })
  })

  test('an invalid skill is retried once with path-only hints', async () => {
    const { requests, statuses, startSkill, replySkill } = skillSetup()
    startSkill()
    replySkill('cmd-0001-aaaa', { ...skillPayload, element: 'void' })
    await vi.waitFor(() => expect(requests).toHaveLength(2))
    expect(requests[1]!.repairHints).toEqual(['element: not an allowed value'])
    replySkill('cmd-0001-aaaa-2')
    await vi.waitFor(() => expect(last(statuses).phase).toBe('preview'))
  })

  test('cancelling during the preview releases the service for a new command', async () => {
    const { kernel, statuses, requests, startSkill, replySkill } = skillSetup()
    startSkill()
    replySkill('cmd-0001-aaaa')
    await vi.waitFor(() => expect(last(statuses).phase).toBe('preview'))
    kernel.events.emit('fx:command-cancel', { id: 'cmd-0001-aaaa' })
    startSkill('cmd-0002-bbbb')
    expect(requests).toHaveLength(2)
  })
})

describe('FxCommandService saved effects', () => {
  const spec = valid as unknown as EffectSpec

  const writer = (names: (string | null)[] = [null, 'Old Glow', null]) => {
    const slots = names.map((name) => (name ? { spec: { ...spec, name } } : null))
    return {
      slots: vi.fn(() => slots),
      put: vi.fn((index: number, next: EffectSpec) => {
        slots[index] = { spec: next }
        return true
      }),
    }
  }

  test('a played effect is not saved by itself and offers every slot with its current name', async () => {
    const saved = writer()
    const { statuses, reply, start } = setup(undefined, null, null, saved)
    start()
    reply('cmd-0001-aaaa', { payload: valid })
    await vi.waitFor(() => expect(phases(statuses)).toEqual(['generating', 'done']))
    expect(saved.put).not.toHaveBeenCalled()
    expect(statuses[1]!.saveSlots).toEqual([null, 'Old Glow', null])
  })

  test('choosing a slot replaces that slot once and names the replay key', async () => {
    const saved = writer()
    const { kernel, statuses, reply, start } = setup(undefined, null, null, saved)
    start()
    reply('cmd-0001-aaaa', { payload: valid })
    await vi.waitFor(() => expect(phases(statuses)).toEqual(['generating', 'done']))
    kernel.events.emit('fx:effect-save', { id: 'other-run', slot: 0 })
    expect(saved.put).not.toHaveBeenCalled()
    kernel.events.emit('fx:effect-save', { id: 'cmd-0001-aaaa', slot: 1 })
    kernel.events.emit('fx:effect-save', { id: 'cmd-0001-aaaa', slot: 2 })
    expect(saved.put).toHaveBeenCalledTimes(1)
    expect(saved.put).toHaveBeenCalledWith(1, expect.objectContaining({ name: 'Snow Waltz' }))
    expect(statuses.at(-1)).toEqual({
      id: 'cmd-0001-aaaa',
      phase: 'done',
      message: 'Saved to slot 6. Press 6 to play it again.',
    })
  })

  test('a memory-only slot warns that the effect will be lost on reload', async () => {
    const saved = { slots: () => [null, null, null], put: () => 'temporary' as const }
    const { kernel, statuses, reply, start } = setup(undefined, null, null, saved)
    start()
    reply('cmd-0001-aaaa', { payload: valid })
    await vi.waitFor(() => expect(phases(statuses)).toEqual(['generating', 'done']))
    kernel.events.emit('fx:effect-save', { id: 'cmd-0001-aaaa', slot: 0 })
    expect(statuses.at(-1)?.message).toContain('Slot 5 is temporary and will be lost on reload')
  })

  test('a rejected save keeps the offer open', async () => {
    const saved = writer()
    saved.put.mockReturnValueOnce(false)
    const { kernel, statuses, reply, start } = setup(undefined, null, null, saved)
    start()
    reply('cmd-0001-aaaa', { payload: valid })
    await vi.waitFor(() => expect(phases(statuses)).toEqual(['generating', 'done']))
    kernel.events.emit('fx:effect-save', { id: 'cmd-0001-aaaa', slot: 0 })
    expect(statuses.at(-1)!.message).toContain('could not be saved')
    expect(statuses.at(-1)!.saveSlots).toHaveLength(3)
    kernel.events.emit('fx:effect-save', { id: 'cmd-0001-aaaa', slot: 0 })
    expect(saved.put).toHaveBeenCalledTimes(2)
  })

  test('an effect that cannot play offers no save', async () => {
    const saved = writer()
    const { kernel, statuses, reply, start } = setup(
      vi.fn(() => false),
      null,
      null,
      saved,
    )
    start()
    reply('cmd-0001-aaaa', { payload: valid })
    await vi.waitFor(() => expect(phases(statuses).at(-1)).toBe('error'))
    expect(statuses.at(-1)!.saveSlots).toBeUndefined()
    kernel.events.emit('fx:effect-save', { id: 'cmd-0001-aaaa', slot: 0 })
    expect(saved.put).not.toHaveBeenCalled()
  })

  test('a replay plays locally and shares with the current quota', async () => {
    const quota = { t: NOW - 120_000, d: Math.floor(NOW / 86_400_000), c: 2 }
    const { service, play, publish, requests } = setup(undefined, quota)
    await expect(service.replay(spec)).resolves.toBe('shared')
    expect(play).toHaveBeenCalledTimes(1)
    expect(publish).toHaveBeenCalledWith(expect.objectContaining({ x: 4, y: 5, spec }), quota)
    expect(requests).toHaveLength(0)
  })

  test('a replay respects the 60 second cooldown and the daily limit', async () => {
    const cooling = setup(undefined, { t: NOW - 10_000, d: Math.floor(NOW / 86_400_000), c: 1 })
    await expect(cooling.service.replay(spec)).resolves.toBe('cooldown')
    const daily = setup(undefined, { t: NOW - 120_000, d: Math.floor(NOW / 86_400_000), c: 20 })
    await expect(daily.service.replay(spec)).resolves.toBe('daily')
    expect(cooling.play).not.toHaveBeenCalled()
    expect(daily.publish).not.toHaveBeenCalled()
  })

  test('a replay is refused while /ai runs or another replay is sharing', async () => {
    const { service, start, publish } = setup()
    start()
    await expect(service.replay(spec)).resolves.toBe('busy')
    service.dispose()
    const second = setup()
    let release: (value: boolean) => void = () => {}
    second.publish.mockImplementationOnce(() => new Promise<boolean>((done) => (release = done)))
    const first = second.service.replay(spec)
    await expect(second.service.replay(spec)).resolves.toBe('busy')
    release(true)
    await expect(first).resolves.toBe('shared')
    expect(publish).not.toHaveBeenCalled()
  })

  test('a hidden lobby or a failed share is reported', async () => {
    const hidden = setup(vi.fn(() => false))
    await expect(hidden.service.replay(spec)).resolves.toBe('hidden')
    const failing = setup()
    failing.publish.mockRejectedValueOnce(new Error('PERMISSION_DENIED'))
    await expect(failing.service.replay(spec)).resolves.toBe('failed')
    await expect(failing.service.replay(spec)).resolves.toBe('shared')
  })
})
