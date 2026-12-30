import type { Dispose, RelayChannel } from '@/kernel/sdk.ts'
import { SHARED_AGENT_CONFIG } from './constants.ts'
import {
  buildBinding,
  deriveChannel,
  type CryptoChannel,
  type KeyIdentity,
  type SharedInvite,
} from './shared-agent-crypto.helper.ts'
import {
  parseDecryptedQuestion,
  parseWireRequest,
  postHelperAsk,
  type DecryptedQuestion,
  type WireRequest,
  type WireResponse,
} from './shared-agent-wire.helper.ts'

interface HostSessionOptions {
  readonly invite: SharedInvite
  readonly identity: KeyIdentity
  readonly channel: RelayChannel
  readonly allowedCallerUid: string
  readonly fetchFn: typeof fetch
  readonly now: () => number
  readonly hostName: () => string
  readonly onStatus: (status: string) => void
}

const HOST_READY_STATUS = 'Sharing this PC’s isolated agent. Keep this tab open.'

class SharedAgentHostSession {
  readonly invite: SharedInvite
  readonly channel: RelayChannel
  allowedCallerUid: string
  private readonly identity: KeyIdentity
  private readonly fetchFn: typeof fetch
  private readonly now: () => number
  private readonly hostName: () => string
  private readonly onStatus: (status: string) => void
  private readonly seen = new Map<string, number>()
  private readonly failures = new Map<string, { count: number; until: number }>()
  private readonly stopWatch: Dispose
  private closed = false
  private busy = false

  constructor(options: HostSessionOptions) {
    this.invite = options.invite
    this.identity = options.identity
    this.channel = options.channel
    this.allowedCallerUid = options.allowedCallerUid
    this.fetchFn = options.fetchFn
    this.now = options.now
    this.hostName = options.hostName
    this.onStatus = options.onStatus
    this.stopWatch = this.channel.watch((from, raw) => {
      if (raw) void this.handleIncoming(from, raw)
    })
  }

  async close(): Promise<void> {
    this.closed = true
    this.stopWatch()
    await this.channel.close().catch(() => undefined)
  }

  private async handleIncoming(callerUid: string, raw: string): Promise<void> {
    const packet = parseWireRequest(raw)
    if (!packet || this.closed) return
    if (
      this.allowedCallerUid &&
      callerUid !== this.allowedCallerUid &&
      callerUid !== this.invite.owner
    ) {
      return
    }
    const now = this.now()
    if (this.seen.has(packet.id) || this.isThrottled(callerUid, now)) return
    this.seen.set(packet.id, now)
    const opened = await this.decryptIncoming(callerUid, packet, now)
    if (!opened) return
    const replyBody = await this.buildReply(callerUid, opened.question)
    const sealed = await opened.cryptoChannel.seal(JSON.stringify(replyBody), 'response')
    const wire: WireResponse = {
      v: 1,
      type: 'res',
      id: packet.id,
      iv: sealed.iv,
      ct: sealed.ct,
    }
    this.channel.send(callerUid, JSON.stringify(wire))
  }

  private isThrottled(callerUid: string, now: number): boolean {
    const failure = this.failures.get(callerUid)
    return Boolean(
      failure && failure.count >= SHARED_AGENT_CONFIG.maxDecryptFailures && failure.until > now,
    )
  }

  private async decryptIncoming(
    callerUid: string,
    packet: WireRequest,
    now: number,
  ): Promise<{ cryptoChannel: CryptoChannel; question: DecryptedQuestion } | null> {
    try {
      const cryptoChannel = await deriveChannel(
        this.identity.privateKey,
        packet.pub,
        this.invite.secret,
        buildBinding(this.invite, callerUid, packet.id, this.identity.pub, packet.pub),
      )
      const plain = await cryptoChannel.open(packet, 'request')
      const question = parseDecryptedQuestion(plain, packet.id, now)
      return question ? { cryptoChannel, question } : null
    } catch {
      const prior = this.failures.get(callerUid)
      const count = prior && prior.until > now ? prior.count + 1 : 1
      this.failures.set(callerUid, {
        count,
        until: now + SHARED_AGENT_CONFIG.failureWindowMs,
      })
      return null
    }
  }

  private async buildReply(
    callerUid: string,
    question: DecryptedQuestion,
  ): Promise<Record<string, unknown>> {
    if (this.busy) {
      return { id: question.id, error: 'Host agent is busy. Try again in a moment.' }
    }
    this.busy = true
    this.onStatus('Answering a teammate request…')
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
        host: this.hostName(),
      }
    } catch (caught) {
      return {
        id: question.id,
        error: caught instanceof Error ? caught.message : 'Host agent failed to respond.',
      }
    } finally {
      this.busy = false
      if (!this.closed) this.onStatus(HOST_READY_STATUS)
    }
  }
}

export { HOST_READY_STATUS, SharedAgentHostSession }
