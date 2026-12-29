import { createStore } from 'zustand/vanilla'
import type { Dispose, Readable, RelayChannel, SessionPort } from '@/kernel/sdk.ts'
import { SHARED_AGENT_CONFIG } from './constants.ts'
import {
  buildBinding,
  buildSharedInvite,
  deriveChannel,
  generateIdentity,
  generateSecret,
  parseSharedInvite,
  tryParseSharedInvite,
  type CryptoChannel,
  type KeyIdentity,
  type SharedInvite,
} from './shared-agent-crypto.helper.ts'
import {
  newConversation,
  readConversation,
  saveConversation,
  storageKeyFor,
  type SharedConversation,
  type StorageLike,
} from './shared-agent-storage.helper.ts'
import {
  fetchHelperConfig,
  parseDecryptedQuestion,
  parseWireRequest,
  postHelperAsk,
  sendEncryptedQuestion,
  type DecryptedQuestion,
  type WireRequest,
  type WireResponse,
} from './shared-agent-wire.helper.ts'

interface SharedAgentSnapshot {
  readonly helperAvailable: boolean
  readonly helperModel: string
  readonly sharing: boolean
  readonly inviteLink: string
  readonly hostStatus: string
  readonly inviteInput: string
  readonly activeOwner: string | null
  readonly conversation: SharedConversation | null
  readonly busy: boolean
  readonly error: string
}

interface SharedAgentOptions {
  readonly session: Readable<SessionPort | null>
  readonly fetch?: typeof fetch
  readonly storage?: StorageLike
  readonly now?: () => number
  readonly origin?: () => string
  readonly initialHash?: string
}

interface HostRuntime {
  readonly invite: SharedInvite
  readonly identity: KeyIdentity
  readonly channel: RelayChannel
  readonly stopWatch: Dispose
  readonly seen: Map<string, number>
  readonly failures: Map<string, { count: number; until: number }>
  busy: boolean
}

const HOST_READY_STATUS = 'Sharing this PC’s isolated agent. Keep this tab open.'

const INITIAL_STATE: SharedAgentSnapshot = {
  helperAvailable: false,
  helperModel: '',
  sharing: false,
  inviteLink: '',
  hostStatus: '',
  inviteInput: '',
  activeOwner: null,
  conversation: null,
  busy: false,
  error: '',
}

const errorMessage = (caught: unknown, fallback: string): string =>
  caught instanceof Error ? caught.message : fallback

class SharedAgentService implements Readable<SharedAgentSnapshot> {
  private readonly store = createStore<SharedAgentSnapshot>()(() => INITIAL_STATE)
  private readonly fetchFn: typeof fetch
  private readonly storage: StorageLike | undefined
  private readonly now: () => number
  private readonly getOrigin: () => string
  private readonly stopSession: Dispose
  private uid: string | null = null
  private host: HostRuntime | null = null
  private activeAsk: AbortController | null = null

  constructor(private readonly options: SharedAgentOptions) {
    this.fetchFn = options.fetch ?? globalThis.fetch.bind(globalThis)
    this.storage =
      options.storage ?? (typeof localStorage === 'undefined' ? undefined : localStorage)
    this.now = options.now ?? Date.now
    this.getOrigin =
      options.origin ??
      (() => (typeof window === 'undefined' ? 'http://localhost:5173' : window.location.origin))
    const initialInvite =
      options.initialHash ?? (typeof window === 'undefined' ? '' : window.location.hash)
    if (initialInvite.startsWith(SHARED_AGENT_CONFIG.hashPrefix)) {
      this.store.setState({ inviteInput: initialInvite })
    }
    this.stopSession = options.session.subscribe((session) => this.follow(session))
    this.follow(options.session.get())
  }

  readonly get = (): SharedAgentSnapshot => this.store.getState()
  readonly subscribe = (listener: (value: SharedAgentSnapshot) => void): Dispose =>
    this.store.subscribe(listener)

  setInviteInput = (value: string): void => {
    this.store.setState({ inviteInput: value, error: '' })
    this.syncConversation(value)
  }

  resetConversation = (): void => {
    const owner = this.get().activeOwner
    if (!this.uid || !owner) return
    const fresh = newConversation()
    saveConversation(this.storage, storageKeyFor(this.uid, owner), fresh)
    this.store.setState({ conversation: fresh, error: '' })
  }

  refreshHelper = async (): Promise<boolean> => {
    const result = await fetchHelperConfig(this.fetchFn)
    this.store.setState({ helperAvailable: result.enabled, helperModel: result.model })
    return result.enabled
  }

  startSharing = async (): Promise<void> => {
    const session = this.options.session.get()
    if (!session?.relay) {
      this.store.setState({ error: 'Relay channel is unavailable. Sign in first.' })
      return
    }
    this.store.setState({ busy: true, error: '' })
    try {
      const ready = await this.refreshHelper()
      if (!ready) {
        throw new Error(
          'Local shared-agent helper is not ready. Configure GATHER_SHARED_AGENT_FOLDER and start pnpm t3-link.',
        )
      }
      await this.stopSharing()
      const identity = await generateIdentity()
      const invite: SharedInvite = {
        owner: session.me.uid,
        session: crypto.randomUUID(),
        secret: generateSecret(),
        pub: identity.pub,
      }
      const channel = session.relay.open(`${SHARED_AGENT_CONFIG.channelPrefix}~${invite.session}`)
      const runtime: HostRuntime = {
        invite,
        identity,
        channel,
        stopWatch: () => undefined,
        seen: new Map(),
        failures: new Map(),
        busy: false,
      }
      const stopWatch = channel.watch((from, raw) => {
        if (raw) void this.handleIncomingRequest(runtime, from, raw)
      })
      this.host = { ...runtime, stopWatch }
      const inviteLink = buildSharedInvite(this.getOrigin(), invite)
      this.store.setState({
        sharing: true,
        inviteLink,
        inviteInput: inviteLink,
        hostStatus: HOST_READY_STATUS,
        error: '',
      })
      this.syncConversation(inviteLink)
    } catch (caught) {
      this.store.setState({ error: errorMessage(caught, 'Unable to start sharing.') })
    } finally {
      this.store.setState({ busy: false })
    }
  }

  stopSharing = async (): Promise<void> => {
    const current = this.host
    this.host = null
    this.store.setState({ sharing: false, inviteLink: '', hostStatus: '' })
    if (!current) return
    current.stopWatch()
    await current.channel.close().catch(() => undefined)
  }

  ask = async (rawQuestion: string): Promise<void> => {
    const session = this.options.session.get()
    const question = rawQuestion.trim()
    if (!session?.relay || !question) return
    if (question.length > SHARED_AGENT_CONFIG.maxQuestionChars) {
      this.store.setState({
        error: `Enter up to ${SHARED_AGENT_CONFIG.maxQuestionChars} characters.`,
      })
      return
    }
    const invite = this.readActiveInvite()
    if (!invite) return
    const updated = this.appendUserMessage(invite.owner, question)
    await this.dispatchQuestion(session, invite, updated, question)
  }

  dispose(): void {
    this.stopSession()
    this.activeAsk?.abort()
    void this.stopSharing()
  }

  private readActiveInvite(): SharedInvite | null {
    try {
      const invite = parseSharedInvite(this.get().inviteInput)
      this.syncConversation(this.get().inviteInput)
      return invite
    } catch (caught) {
      this.store.setState({ error: errorMessage(caught, 'Invalid invite link.') })
      return null
    }
  }

  private appendUserMessage(ownerUid: string, question: string): SharedConversation {
    const current = this.get().conversation ?? newConversation()
    const updated: SharedConversation = {
      ...current,
      messages: [...current.messages, { role: 'user', text: question }],
    }
    this.persistConversation(ownerUid, updated)
    return updated
  }

  private async dispatchQuestion(
    session: SessionPort,
    invite: SharedInvite,
    updated: SharedConversation,
    question: string,
  ): Promise<void> {
    this.store.setState({ busy: true, error: '' })
    this.activeAsk?.abort()
    const controller = new AbortController()
    this.activeAsk = controller
    const sameUserHost =
      this.host !== null &&
      this.host.invite.session === invite.session &&
      invite.owner === session.me.uid
    const channel = sameUserHost
      ? this.host!.channel
      : session.relay!.open(`${SHARED_AGENT_CONFIG.channelPrefix}~${invite.session}`)
    try {
      const reply = await sendEncryptedQuestion({
        channel,
        callerUid: session.me.uid,
        invite,
        conversationId: updated.id,
        question,
        now: this.now(),
        signal: controller.signal,
      })
      if (this.uid !== session.me.uid || controller.signal.aborted) return
      const next: SharedConversation = {
        ...updated,
        messages: [
          ...updated.messages,
          { role: 'agent', text: reply.text, host: reply.host, threadId: reply.threadId },
        ],
      }
      this.persistConversation(invite.owner, next)
    } catch (caught) {
      if (!controller.signal.aborted) {
        this.store.setState({ error: errorMessage(caught, 'Agent request failed.') })
      }
    } finally {
      if (this.activeAsk === controller) this.activeAsk = null
      this.store.setState({ busy: false })
      if (!sameUserHost) await channel.close().catch(() => undefined)
    }
  }

  private follow(session: SessionPort | null): void {
    const nextUid = session?.me.uid ?? null
    if (nextUid === this.uid) return
    this.activeAsk?.abort()
    void this.stopSharing()
    this.uid = nextUid
    if (!nextUid) {
      this.store.setState({ ...INITIAL_STATE, inviteInput: this.get().inviteInput })
      return
    }
    this.syncConversation(this.get().inviteInput)
    void this.refreshHelper()
  }

  private syncConversation(inviteRaw: string): void {
    const parsed = tryParseSharedInvite(inviteRaw)
    if (!this.uid || !parsed) {
      this.store.setState({ activeOwner: null, conversation: null })
      return
    }
    const conversation = readConversation(this.storage, storageKeyFor(this.uid, parsed.owner))
    this.store.setState({ activeOwner: parsed.owner, conversation })
  }

  private persistConversation(ownerUid: string, conversation: SharedConversation): void {
    if (!this.uid) return
    saveConversation(this.storage, storageKeyFor(this.uid, ownerUid), conversation)
    this.store.setState({ activeOwner: ownerUid, conversation })
  }

  private async handleIncomingRequest(
    runtime: HostRuntime,
    callerUid: string,
    raw: string,
  ): Promise<void> {
    const packet = parseWireRequest(raw)
    if (!packet || this.host?.invite.session !== runtime.invite.session) return
    const now = this.now()
    if (runtime.seen.has(packet.id) || this.isThrottled(runtime, callerUid, now)) return
    runtime.seen.set(packet.id, now)
    const opened = await this.decryptIncoming(runtime, callerUid, packet, now)
    if (!opened) return
    const replyBody = await this.buildHostReply(runtime, callerUid, opened.question)
    const sealed = await opened.cryptoChannel.seal(JSON.stringify(replyBody), 'response')
    const wire: WireResponse = {
      v: 1,
      type: 'res',
      id: packet.id,
      iv: sealed.iv,
      ct: sealed.ct,
    }
    runtime.channel.send(callerUid, JSON.stringify(wire))
  }

  private isThrottled(runtime: HostRuntime, callerUid: string, now: number): boolean {
    const failure = runtime.failures.get(callerUid)
    return Boolean(
      failure && failure.count >= SHARED_AGENT_CONFIG.maxDecryptFailures && failure.until > now,
    )
  }

  private async decryptIncoming(
    runtime: HostRuntime,
    callerUid: string,
    packet: WireRequest,
    now: number,
  ): Promise<{ cryptoChannel: CryptoChannel; question: DecryptedQuestion } | null> {
    try {
      const cryptoChannel = await deriveChannel(
        runtime.identity.privateKey,
        packet.pub,
        runtime.invite.secret,
        buildBinding(runtime.invite, callerUid, packet.id, runtime.identity.pub, packet.pub),
      )
      const plain = await cryptoChannel.open(packet, 'request')
      const question = parseDecryptedQuestion(plain, packet.id, now)
      return question ? { cryptoChannel, question } : null
    } catch {
      const prior = runtime.failures.get(callerUid)
      const count = prior && prior.until > now ? prior.count + 1 : 1
      runtime.failures.set(callerUid, {
        count,
        until: now + SHARED_AGENT_CONFIG.failureWindowMs,
      })
      return null
    }
  }

  private async buildHostReply(
    runtime: HostRuntime,
    callerUid: string,
    question: DecryptedQuestion,
  ): Promise<Record<string, unknown>> {
    if (runtime.busy) {
      return { id: question.id, error: 'Host agent is busy. Try again in a moment.' }
    }
    runtime.busy = true
    this.store.setState({ hostStatus: 'Answering a teammate request…' })
    try {
      const answer = await postHelperAsk(this.fetchFn, {
        callerUid,
        conversationId: question.conversationId,
        requestId: question.id,
        question: question.question,
      })
      return {
        id: question.id,
        text: answer.text,
        threadId: answer.threadId,
        host: this.options.session.get()?.me.displayName ?? 'Shared Agent',
      }
    } catch (caught) {
      return {
        id: question.id,
        error: errorMessage(caught, 'Host agent failed to respond.'),
      }
    } finally {
      runtime.busy = false
      if (this.host?.invite.session === runtime.invite.session) {
        this.store.setState({ hostStatus: HOST_READY_STATUS })
      }
    }
  }
}

export { SharedAgentService }
export type { SharedAgentOptions, SharedAgentSnapshot }
