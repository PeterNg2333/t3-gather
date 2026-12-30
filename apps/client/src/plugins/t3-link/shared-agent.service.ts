import { createStore } from 'zustand/vanilla'
import type { Dispose, Readable, SessionPort } from '@/kernel/sdk.ts'
import { SHARED_AGENT_CONFIG } from './constants.ts'
import {
  parseBridgeAuthHash,
  submitBridgeAuth,
  type BridgeAuthPrompt,
} from './shared-agent-auth.helper.ts'
import {
  buildSharedInvite,
  generateIdentity,
  generateSecret,
  parseSharedInvite,
  tryParseSharedInvite,
  type SharedInvite,
} from './shared-agent-crypto.helper.ts'
import { HOST_READY_STATUS, SharedAgentHostSession } from './shared-agent-host.helper.ts'
import {
  newConversation,
  readConversation,
  saveConversation,
  storageKeyFor,
  type SharedConversation,
  type StorageLike,
} from './shared-agent-storage.helper.ts'
import { fetchHelperConfig, sendEncryptedQuestion } from './shared-agent-wire.helper.ts'

interface SharedAgentSnapshot {
  readonly myUid: string | null
  readonly helperAvailable: boolean
  readonly helperModel: string
  readonly sharing: boolean
  readonly allowedCallerUid: string
  readonly inviteLink: string
  readonly hostStatus: string
  readonly inviteInput: string
  readonly activeOwner: string | null
  readonly conversation: SharedConversation | null
  readonly bridgeAuthPrompt: BridgeAuthPrompt | null
  readonly bridgeAuthStatus: string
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

const INITIAL_STATE: SharedAgentSnapshot = {
  myUid: null,
  helperAvailable: false,
  helperModel: '',
  sharing: false,
  allowedCallerUid: '',
  inviteLink: '',
  hostStatus: '',
  inviteInput: '',
  activeOwner: null,
  conversation: null,
  bridgeAuthPrompt: null,
  bridgeAuthStatus: '',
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
  private host: SharedAgentHostSession | null = null
  private activeAsk: AbortController | null = null

  constructor(private readonly options: SharedAgentOptions) {
    this.fetchFn = options.fetch ?? globalThis.fetch.bind(globalThis)
    this.storage =
      options.storage ?? (typeof localStorage === 'undefined' ? undefined : localStorage)
    this.now = options.now ?? Date.now
    this.getOrigin =
      options.origin ??
      (() => (typeof window === 'undefined' ? 'http://localhost:5173' : window.location.origin))
    const initialHash =
      options.initialHash ?? (typeof window === 'undefined' ? '' : window.location.hash)
    if (initialHash.startsWith(SHARED_AGENT_CONFIG.hashPrefix)) {
      this.store.setState({ inviteInput: initialHash })
    }
    const bridgeAuthPrompt = parseBridgeAuthHash(initialHash)
    if (bridgeAuthPrompt) {
      this.store.setState({ bridgeAuthPrompt })
    }
    this.stopSession = options.session.subscribe((session) => this.follow(session))
    this.follow(options.session.get())
  }

  readonly get = (): SharedAgentSnapshot => this.store.getState()
  readonly subscribe = (listener: (value: SharedAgentSnapshot) => void): Dispose =>
    this.store.subscribe(listener)

  setAllowedCallerUid = (uid: string): void => {
    const clean = uid.trim()
    if (this.host) this.host.allowedCallerUid = clean
    this.store.setState({ allowedCallerUid: clean })
  }

  setBridgeAuthHash = (hash: string): boolean => {
    const prompt = parseBridgeAuthHash(hash)
    if (!prompt) return false
    this.store.setState({ bridgeAuthPrompt: prompt, bridgeAuthStatus: '', error: '' })
    return true
  }

  cancelBridgeAuth = (): void => {
    this.store.setState({
      bridgeAuthPrompt: null,
      bridgeAuthStatus: 'Cancelled local CLI sign-in.',
    })
  }

  approveBridgeAuth = async (): Promise<void> => {
    const prompt = this.get().bridgeAuthPrompt
    const session = this.options.session.get()
    if (!prompt || !session?.readBridgeAuth) {
      this.store.setState({ error: 'Sign in with Google in Gather before approving local CLI.' })
      return
    }
    const credentials = session.readBridgeAuth()
    if (!credentials) {
      this.store.setState({ error: 'Google sign-in session is not ready yet.' })
      return
    }
    this.store.setState({ busy: true, error: '' })
    try {
      await submitBridgeAuth(this.fetchFn, prompt, credentials)
      this.store.setState({
        bridgeAuthPrompt: null,
        bridgeAuthStatus: `Approved local CLI for ${credentials.email || credentials.uid}. Return to your terminal.`,
      })
    } catch (caught) {
      this.store.setState({ error: errorMessage(caught, 'Failed to approve local CLI.') })
    } finally {
      this.store.setState({ busy: false })
    }
  }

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
      this.host = new SharedAgentHostSession({
        invite,
        identity,
        channel,
        allowedCallerUid: this.get().allowedCallerUid,
        fetchFn: this.fetchFn,
        now: this.now,
        hostName: () => this.options.session.get()?.me.displayName ?? 'Shared Agent',
        onStatus: (hostStatus) => this.store.setState({ hostStatus }),
      })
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
    if (current) await current.close()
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
      const current = this.get()
      this.store.setState({
        ...INITIAL_STATE,
        inviteInput: current.inviteInput,
        bridgeAuthPrompt: current.bridgeAuthPrompt,
      })
      return
    }
    this.store.setState({ myUid: nextUid })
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
}

export { SharedAgentService }
export type { SharedAgentOptions, SharedAgentSnapshot }
