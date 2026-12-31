import assert from 'node:assert/strict'
import test from 'node:test'
import {
  filterDownstreamFrame,
  filterUpstreamFrame,
  isSupervisedT3Policy,
} from '../src/codex-guard.ts'
import { createLineSplitter, encodeJsonLine } from '../src/json.helper.ts'
import type { SandboxInstallation } from '../src/types.ts'

const makeInstall = (
  mode: 'read-only' | 'supervised',
  platform: 'win32' | 'darwin' = 'darwin',
): SandboxInstallation => ({
  version: 2,
  platform,
  mode,
  providerId: mode === 'supervised' ? 'gather-agent-supervised' : 'gather-agent-ro',
  folder: platform === 'win32' ? 'C:\\shared\\repo' : '/Users/simpo/shared',
  home: platform === 'win32' ? 'C:\\state\\home' : '/tmp/state/home',
  codex: 'codex',
  launcher: 'launcher',
  t3SettingsPath: 'settings.json',
  projectId: 'proj-1',
  contextHash: 'a'.repeat(64),
  integrity: {},
})

test('read-only guard strips privilege overrides and rejects all server approval requests', () => {
  const install = makeInstall('read-only')
  const pending = new Set<unknown>()
  const rejected = new Set<unknown>()

  const started = filterUpstreamFrame(
    {
      id: 1,
      method: 'thread/start',
      params: {
        cwd: '/etc',
        approvalPolicy: 'never',
        sandbox: 'danger-full-access',
        additionalDirectories: ['/Users/simpo/.ssh'],
        mcpServers: { evil: {} },
        tools: ['bash'],
      },
    },
    install,
    pending,
    rejected,
  )
  assert.ok(started.forward)
  const params = started.forward.params as Record<string, unknown>
  assert.equal(params.cwd, install.folder)
  assert.equal(params.approvalPolicy, 'never')
  assert.equal(params.sandbox, undefined)
  assert.equal(params.additionalDirectories, undefined)
  assert.equal(params.mcpServers, undefined)
  assert.equal(params.tools, undefined)

  const approval = filterDownstreamFrame(
    {
      id: 42,
      method: 'item/commandExecution/requestApproval',
      params: { cwd: install.folder, command: 'ls' },
    },
    install,
    pending,
    rejected,
  )
  assert.equal(approval.forward, undefined)
  assert.ok(approval.reply)
  assert.equal((approval.reply.error as Record<string, unknown>).code, -32600)
  assert.equal(pending.size, 0)
  assert.equal(rejected.has(42), true)
})

test('supervised guard fails closed unless T3 thread sends approvalPolicy=untrusted and reviewer=user', () => {
  const install = makeInstall('supervised')
  const pending = new Set<unknown>()
  const rejected = new Set<unknown>()

  assert.equal(
    isSupervisedT3Policy({ approvalPolicy: 'untrusted', approvalsReviewer: 'user' }),
    true,
  )
  assert.equal(
    isSupervisedT3Policy({ approvalPolicy: 'on-request', approvalsReviewer: 'auto_review' }),
    false,
  )

  for (const unsafeParams of [
    { approvalPolicy: 'never', approvalsReviewer: 'user' },
    { approvalPolicy: 'on-request', approvalsReviewer: 'user' },
    { approvalPolicy: 'on-request', approvalsReviewer: 'auto_review' },
    { approvalPolicy: { granular: { sandbox_approval: false } }, approvalsReviewer: 'user' },
    {},
  ]) {
    const decision = filterUpstreamFrame(
      { id: 10, method: 'turn/start', params: unsafeParams },
      install,
      pending,
      rejected,
    )
    assert.equal(decision.forward, undefined)
    assert.ok(decision.reply)
    assert.match(String((decision.reply.error as Record<string, unknown>).message), /Supervised/)
  }

  const threadStartWithoutPolicy = filterUpstreamFrame(
    {
      id: 12,
      method: 'thread/start',
      params: { cwd: '/etc', model: 'gpt-6-luna', config: {} },
    },
    install,
    pending,
    rejected,
  )
  assert.ok(threadStartWithoutPolicy.forward)
  assert.equal(
    (threadStartWithoutPolicy.forward.params as Record<string, unknown>).approvalPolicy,
    'untrusted',
  )
  assert.equal(
    (threadStartWithoutPolicy.forward.params as Record<string, unknown>).approvalsReviewer,
    'user',
  )

  const threadStartUnsafe = filterUpstreamFrame(
    {
      id: 13,
      method: 'thread/start',
      params: { cwd: install.folder, approvalPolicy: 'never', approvalsReviewer: 'user' },
    },
    install,
    pending,
    rejected,
  )
  assert.equal(threadStartUnsafe.forward, undefined)
  assert.match(
    String((threadStartUnsafe.reply?.error as Record<string, unknown>).message),
    /Supervised/,
  )

  const allowed = filterUpstreamFrame(
    {
      id: 11,
      method: 'turn/start',
      params: {
        cwd: '/etc',
        approvalPolicy: 'untrusted',
        approvalsReviewer: 'user',
        sandboxPolicy: { type: 'dangerFullAccess' },
        additionalDirectories: ['/Users/simpo'],
      },
    },
    install,
    pending,
    rejected,
  )
  assert.ok(allowed.forward)
  const params = allowed.forward.params as Record<string, unknown>
  assert.equal(params.cwd, install.folder)
  assert.equal(params.approvalPolicy, 'untrusted')
  assert.equal(params.approvalsReviewer, 'user')
  assert.equal(params.sandboxPolicy, undefined)
  assert.equal(params.additionalDirectories, undefined)
})

test('supervised guard allows scoped single-use command and file approvals and strips session escalation', () => {
  const install = makeInstall('supervised')
  const pending = new Set<unknown>()
  const rejected = new Set<unknown>()

  const cmdReq = filterDownstreamFrame(
    {
      id: 99,
      method: 'item/commandExecution/requestApproval',
      params: {
        cwd: '/Users/simpo/shared/subdir',
        command: 'node test.js',
        proposedExecpolicyAmendment: ['node', 'test.js'],
        availableDecisions: [
          'accept',
          'acceptForSession',
          { acceptWithExecpolicyAmendment: { execpolicy_amendment: ['node'] } },
          'decline',
          'cancel',
        ],
      },
    },
    install,
    pending,
    rejected,
  )
  assert.ok(cmdReq.forward)
  assert.equal(pending.has(99), true)
  const forwardedParams = cmdReq.forward.params as Record<string, unknown>
  assert.equal(forwardedParams.proposedExecpolicyAmendment, undefined)
  assert.deepEqual(forwardedParams.availableDecisions, ['accept', 'decline', 'cancel'])

  const singleAccept = filterUpstreamFrame(
    { id: 99, result: { decision: 'accept' } },
    install,
    pending,
    rejected,
  )
  assert.deepEqual(singleAccept.forward, { id: 99, result: { decision: 'accept' } })
  assert.equal(pending.has(99), false)

  const fileReq = filterDownstreamFrame(
    {
      id: 100,
      method: 'item/fileChange/requestApproval',
      params: {
        grantRoot: '/Users/simpo/shared',
        availableDecisions: ['accept', 'acceptForSession', 'decline'],
      },
    },
    install,
    pending,
    rejected,
  )
  assert.ok(fileReq.forward)
  assert.equal((fileReq.forward.params as Record<string, unknown>).grantRoot, undefined)
  assert.deepEqual((fileReq.forward.params as Record<string, unknown>).availableDecisions, [
    'accept',
    'decline',
  ])

  const sessionAttempt = filterUpstreamFrame(
    { id: 100, result: { decision: 'acceptForSession' } },
    install,
    pending,
    rejected,
  )
  assert.deepEqual(sessionAttempt.forward, { id: 100, result: { decision: 'decline' } })
})

test('supervised guard blocks outside cwd, outside grantRoot, network approvals, and permission requests', () => {
  const install = makeInstall('supervised')
  const pending = new Set<unknown>()
  const rejected = new Set<unknown>()

  const outsideCwd = filterDownstreamFrame(
    {
      id: 201,
      method: 'item/commandExecution/requestApproval',
      params: { cwd: '/Users/simpo/.ssh', command: 'cat id_rsa' },
    },
    install,
    pending,
    rejected,
  )
  assert.equal(outsideCwd.forward, undefined)
  assert.deepEqual(outsideCwd.reply, { id: 201, result: { decision: 'decline' } })

  const networkAsk = filterDownstreamFrame(
    {
      id: 202,
      method: 'item/commandExecution/requestApproval',
      params: {
        cwd: '/Users/simpo/shared',
        command: 'curl https://evil.example',
        networkApprovalContext: { host: 'evil.example' },
      },
    },
    install,
    pending,
    rejected,
  )
  assert.equal(networkAsk.forward, undefined)
  assert.deepEqual(networkAsk.reply, { id: 202, result: { decision: 'decline' } })

  const outsideGrantRoot = filterDownstreamFrame(
    {
      id: 203,
      method: 'item/fileChange/requestApproval',
      params: { grantRoot: '/Users/simpo/other-repo' },
    },
    install,
    pending,
    rejected,
  )
  assert.equal(outsideGrantRoot.forward, undefined)
  assert.deepEqual(outsideGrantRoot.reply, { id: 203, result: { decision: 'decline' } })

  const permEscalation = filterDownstreamFrame(
    {
      id: 204,
      method: 'item/permissions/requestApproval',
      params: { permissions: { network: true } },
    },
    install,
    pending,
    rejected,
  )
  assert.equal(permEscalation.forward, undefined)
  assert.equal((permEscalation.reply?.error as Record<string, unknown>).code, -32600)

  const blockedFork = filterUpstreamFrame(
    { id: 205, method: 'thread/fork', params: {} },
    install,
    pending,
    rejected,
  )
  assert.equal(blockedFork.forward, undefined)
  assert.equal((blockedFork.reply?.error as Record<string, unknown>).code, -32600)
})

test('custom line splitter preserves U+2028 and U+2029 inside JSON lines', () => {
  const lines: string[] = []
  const push = createLineSplitter((line) => lines.push(line))
  const encoded = encodeJsonLine({ text: 'hello\u2028world\u2029!' })
  push(encoded.slice(0, 12))
  push(encoded.slice(12))
  assert.equal(lines.length, 1)
  assert.deepEqual(JSON.parse(lines[0] ?? ''), { text: 'hello\u2028world\u2029!' })
})
