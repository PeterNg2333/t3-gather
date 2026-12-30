import { describe, expect, it } from 'vitest'
import {
  readableOf,
  type BridgeAuthExport,
  type ReceiveRelay,
  type RelayChannel,
  type RelayPort,
  type SessionPort,
} from '@/kernel/sdk.ts'
import { parseBridgeAuthHash } from '@/plugins/t3-link/shared-agent-auth.helper.ts'
import {
  buildBinding,
  buildSharedInvite,
  deriveChannel,
  generateIdentity,
  generateSecret,
  parseSharedInvite,
} from '@/plugins/t3-link/shared-agent-crypto.helper.ts'
import {
  readConversation,
  saveConversation,
  storageKeyFor,
} from '@/plugins/t3-link/shared-agent-storage.helper.ts'
import { SharedAgentService } from '@/plugins/t3-link/shared-agent.service.ts'

class InMemoryRelayBus {
  private readonly watchers = new Map<string, Set<ReceiveRelay>>()

  portFor(uid: string): RelayPort {
    return {
      open: (channelId: string): RelayChannel => {
        const key = `${channelId}:${uid}`
        const localStops = new Set<() => void>()
        return {
          send: (to: string, message: string) => {
            const targetKey = `${channelId}:${to}`
            const listeners = [...(this.watchers.get(targetKey) ?? [])]
            queueMicrotask(() => {
              for (const listener of listeners) listener(uid, message)
            })
          },
          watch: (receive: ReceiveRelay) => {
            const set = this.watchers.get(key) ?? new Set<ReceiveRelay>()
            set.add(receive)
            this.watchers.set(key, set)
            const stop = () => {
              set.delete(receive)
              localStops.delete(stop)
            }
            localStops.add(stop)
            return stop
          },
          close: async () => {
            for (const stop of [...localStops]) stop()
          },
        }
      },
    }
  }
}

const makeStorage = () => {
  const map = new Map<string, string>()
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value)
    },
    removeItem: (key: string) => {
      map.delete(key)
    },
  }
}

const makeSession = (
  uid: string,
  displayName: string,
  relay: RelayPort,
  bridgeAuth?: BridgeAuthExport,
): SessionPort =>
  ({
    me: { uid, displayName, email: `${uid}@example.com`, photoUrl: null },
    relay,
    ...(bridgeAuth ? { readBridgeAuth: () => bridgeAuth } : {}),
  }) as unknown as SessionPort

describe('shared-agent crypto & storage helpers', () => {
  it('round-trips ECDH + AES-GCM messages and rejects wrong caller or secret', async () => {
    const host = await generateIdentity()
    const caller = await generateIdentity()
    const invite = {
      owner: 'owner-1',
      session: 'sess-1',
      secret: generateSecret(),
      pub: host.pub,
    }
    const url = buildSharedInvite('https://t3-gather.example', invite)
    expect(parseSharedInvite(url)).toEqual(invite)

    const binding = buildBinding(invite, 'caller-1', 'req-1', host.pub, caller.pub)
    const callerChan = await deriveChannel(caller.privateKey, host.pub, invite.secret, binding)
    const hostChan = await deriveChannel(host.privateKey, caller.pub, invite.secret, binding)
    const sealed = await callerChan.seal('hello team', 'request')
    expect(await hostChan.open(sealed, 'request')).toBe('hello team')

    const wrongCaller = await deriveChannel(
      host.privateKey,
      caller.pub,
      invite.secret,
      buildBinding(invite, 'caller-2', 'req-1', host.pub, caller.pub),
    )
    await expect(wrongCaller.open(sealed, 'request')).rejects.toThrow()
  })

  it('recovers safely from malformed storage data', () => {
    const storage = makeStorage()
    const key = storageKeyFor('alice', 'peter')
    storage.setItem(key, '{bad-json')
    const fresh = readConversation(storage, key)
    expect(fresh.messages).toEqual([])
    saveConversation(storage, key, {
      id: fresh.id,
      messages: [{ role: 'user', text: 'hi' }],
    })
    expect(readConversation(storage, key).messages).toEqual([{ role: 'user', text: 'hi' }])
  })
})

describe('SharedAgentService host-to-caller relay flow', () => {
  it('delivers encrypted questions from a teammate to the host local helper and preserves conversation history', async () => {
    const bus = new InMemoryRelayBus()
    const helperCalls: Array<{ callerUid: string; conversationId: string; question: string }> = []
    const hostFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/shared-agent/config')) {
        return new Response(
          JSON.stringify({
            enabled: true,
            providerId: 'gather-codex-isolated',
            model: 'gpt-6.1-sol',
          }),
          { status: 200 },
        )
      }
      if (url.endsWith('/shared-agent/ask')) {
        const body = JSON.parse(String(init?.body)) as {
          callerUid: string
          conversationId: string
          question: string
        }
        helperCalls.push(body)
        return new Response(
          JSON.stringify({
            threadId: 'mcp:thread-1',
            text: `Answered for ${body.callerUid}: ${body.question}`,
            providerId: 'gather-codex-isolated',
            model: 'gpt-6.1-sol',
            scopeEnforcement: 'os-read-only',
          }),
          { status: 200 },
        )
      }
      return new Response('not found', { status: 404 })
    }) as typeof fetch

    const callerFetch = (async () => {
      throw new Error('No local helper on teammate PC')
    }) as typeof fetch

    const hostSession = readableOf<SessionPort | null>(
      makeSession('peter-uid', 'Peter', bus.portFor('peter-uid')),
    )
    const teammateSession = readableOf<SessionPort | null>(
      makeSession('fellow-uid', 'Fellow', bus.portFor('fellow-uid')),
    )

    const hostService = new SharedAgentService({
      session: hostSession,
      fetch: hostFetch,
      storage: makeStorage(),
      origin: () => 'https://t3-gather-daddc576.web.app',
    })
    const teammateService = new SharedAgentService({
      session: teammateSession,
      fetch: callerFetch,
      storage: makeStorage(),
      origin: () => 'https://t3-gather-daddc576.web.app',
    })

    try {
      await hostService.startSharing()
      expect(hostService.get().sharing).toBe(true)
      const inviteLink = hostService.get().inviteLink
      expect(inviteLink).toContain('#shared-agent?')

      teammateService.setInviteInput(inviteLink)
      expect(teammateService.get().activeOwner).toBe('peter-uid')

      await teammateService.ask('What is ticket T-104?')
      expect(helperCalls).toHaveLength(1)
      expect(helperCalls[0]?.callerUid).toBe('fellow-uid')
      expect(teammateService.get().conversation?.messages).toEqual([
        { role: 'user', text: 'What is ticket T-104?' },
        {
          role: 'agent',
          text: 'Answered for fellow-uid: What is ticket T-104?',
          host: 'Peter',
          threadId: 'mcp:thread-1',
        },
      ])

      await hostService.ask('Self test question')
      expect(helperCalls).toHaveLength(2)
      expect(helperCalls[1]?.callerUid).toBe('peter-uid')
    } finally {
      hostService.dispose()
      teammateService.dispose()
    }
  })

  it('restricts incoming relay requests to the designated teammate UID when locked', async () => {
    const bus = new InMemoryRelayBus()
    const helperCalls: string[] = []
    const hostFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/shared-agent/config')) {
        return new Response(
          JSON.stringify({
            enabled: true,
            providerId: 'gather-codex-isolated',
            model: 'gpt-6-luna',
          }),
          { status: 200 },
        )
      }
      const body = JSON.parse(String(init?.body)) as { callerUid: string; question: string }
      helperCalls.push(body.callerUid)
      return new Response(
        JSON.stringify({
          threadId: 'mcp:t-1',
          text: `OK:${body.callerUid}`,
          providerId: 'gather-codex-isolated',
          model: 'gpt-6-luna',
          scopeEnforcement: 'os-read-only',
        }),
        { status: 200 },
      )
    }) as typeof fetch

    const hostService = new SharedAgentService({
      session: readableOf<SessionPort | null>(
        makeSession('peter-uid', 'Peter', bus.portFor('peter-uid')),
      ),
      fetch: hostFetch,
      storage: makeStorage(),
      origin: () => 'https://t3-gather-daddc576.web.app',
    })
    const aliceService = new SharedAgentService({
      session: readableOf<SessionPort | null>(
        makeSession('alice-uid', 'Alice', bus.portFor('alice-uid')),
      ),
      fetch: (async () => new Response('', { status: 404 })) as typeof fetch,
      storage: makeStorage(),
      origin: () => 'https://t3-gather-daddc576.web.app',
    })
    const bobService = new SharedAgentService({
      session: readableOf<SessionPort | null>(
        makeSession('bob-uid', 'Bob', bus.portFor('bob-uid')),
      ),
      fetch: (async () => new Response('', { status: 404 })) as typeof fetch,
      storage: makeStorage(),
      origin: () => 'https://t3-gather-daddc576.web.app',
    })
    try {
      hostService.setAllowedCallerUid('alice-uid')
      await hostService.startSharing()
      const inviteLink = hostService.get().inviteLink

      aliceService.setInviteInput(inviteLink)
      await aliceService.ask('Allowed ask')
      expect(helperCalls).toEqual(['alice-uid'])

      bobService.setInviteInput(inviteLink)
      const bobAsk = bobService.ask('Blocked ask')
      await new Promise((resolve) => setTimeout(resolve, 30))
      expect(helperCalls).toEqual(['alice-uid'])
      bobService.dispose()
      await bobAsk
    } finally {
      hostService.dispose()
      aliceService.dispose()
    }
  })

  it('validates bridge auth handoff hashes and only submits on explicit approval', async () => {
    expect(parseBridgeAuthHash('#shared-agent-auth?port=80&state=abcdefghijklmnop&role=host')).toBe(
      null,
    )
    expect(parseBridgeAuthHash('#shared-agent-auth?port=45123&state=short&role=host')).toBe(null)
    expect(
      parseBridgeAuthHash('#shared-agent-auth?port=45123&state=abcdefghijklmnop&role=bad'),
    ).toBe(null)

    const posted: Array<{ url: string; body: Record<string, unknown> }> = []
    const fetchSpy = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/shared-agent/config')) {
        return new Response(JSON.stringify({ enabled: false, model: '' }), { status: 200 })
      }
      posted.push({ url, body: JSON.parse(String(init?.body)) as Record<string, unknown> })
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    }) as typeof fetch

    const bus = new InMemoryRelayBus()
    const service = new SharedAgentService({
      session: readableOf<SessionPort | null>(
        makeSession('peter-uid', 'Peter', bus.portFor('peter-uid'), {
          uid: 'peter-uid',
          email: 'peter@example.com',
          displayName: 'Peter',
          refreshToken: 'rt-123',
          apiKey: 'api-key',
          databaseUrl: 'https://demo.firebaseio.com',
        }),
      ),
      fetch: fetchSpy,
      storage: makeStorage(),
      initialHash: '#shared-agent-auth?port=45123&state=abcdefghijklmnop1234&role=caller',
    })
    try {
      expect(service.get().bridgeAuthPrompt).toEqual({
        port: 45123,
        state: 'abcdefghijklmnop1234',
        role: 'caller',
      })
      expect(posted).toHaveLength(0)

      await service.approveBridgeAuth()
      expect(posted).toEqual([
        {
          url: 'http://127.0.0.1:45123/callback',
          body: {
            state: 'abcdefghijklmnop1234',
            uid: 'peter-uid',
            email: 'peter@example.com',
            displayName: 'Peter',
            refreshToken: 'rt-123',
            apiKey: 'api-key',
            databaseUrl: 'https://demo.firebaseio.com',
          },
        },
      ])
      expect(service.get().bridgeAuthPrompt).toBeNull()
      expect(service.get().bridgeAuthStatus).toContain('Approved local CLI')
    } finally {
      service.dispose()
    }
  })
})
