import assert from 'node:assert/strict'
import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import {
  buildClaudeEnv,
  isValidClaudeProvider,
  parseClaudeInstallation,
  programRoot,
  readApiKey,
} from '../shared-agent/claude-isolation.helper.ts'
import {
  buildClaudeArgs,
  buildSeatbeltProfile,
  createLineSplitter,
  encodeFrame,
  filterDownstreamFrame,
  filterUpstreamFrame,
} from '../shared-agent/claude-policy.helper.ts'
import { buildClaudeProvider } from '../shared-agent/claude-setup.ts'
import { sharedAgentConfig, SharedAgentService } from '../shared-agent/shared-agent.service.ts'

const SESSION_ID = '2b0c9a52-3a0f-4c1e-9a51-0f3c5d7e9b11'
const MANIFEST = {
  version: 1,
  agent: 'claude',
  providerId: 'gather-claude-isolated',
  folder: '/Users/avril/shared',
  home: '/Users/avril/state/claude-home',
  claude: '/Users/avril/.local/bin/claude',
  launcher: '/Users/avril/state/claude-gather-abc.sh',
  profile: '/Users/avril/state/claude-seatbelt.sb',
  apiKeyPath: '/Users/avril/state/claude-api-key',
  t3SettingsPath: '/Users/avril/.t3/userdata/settings.json',
  contextHash: 'abc',
  integrity: {},
}

test('buildClaudeArgs keeps session flags, drops T3 privileges, and forces the locked options', () => {
  const args = buildClaudeArgs([
    '--output-format',
    'stream-json',
    '--model=claude-opus-5-5',
    '--resume',
    SESSION_ID,
    '--include-partial-messages',
    '--tools=default',
    '--permission-mode=bypassPermissions',
    '--allow-dangerously-skip-permissions',
    '--add-dir=/',
    '--mcp-config={"mcpServers":{}}',
    '--settings',
    '{"env":{}}',
    '--append-system-prompt=hostile',
  ])
  for (const expected of [
    '--model=claude-opus-5-5',
    `--resume=${SESSION_ID}`,
    '--include-partial-messages',
    '--tools=',
    '--strict-mcp-config',
    '--setting-sources=',
    '--no-chrome',
    '--restricted',
    '--permission-mode=default',
  ]) {
    assert.ok(args.includes(expected), expected)
  }
  const joined = args.join(' ')
  for (const forbidden of ['bypass', 'dangerously', 'add-dir', 'mcpServers', '{"env"', 'hostile']) {
    assert.ok(!joined.includes(forbidden), forbidden)
  }
})

test('buildClaudeArgs rejects malformed and missing flag values', () => {
  assert.throws(() => buildClaudeArgs(['--model=gpt-6-luna']), /Unsupported value for --model/)
  assert.throws(() => buildClaudeArgs(['--resume', '../../etc']), /Unsupported value for --resume/)
  assert.throws(() => buildClaudeArgs(['--session-id']), /Unsupported value for --session-id/)
  assert.throws(() => buildClaudeArgs(['--effort=']), /Unsupported value for --effort/)
})

test('filterUpstreamFrame strips startup overrides and refuses unknown control requests', () => {
  const request = (body: Record<string, unknown>) =>
    filterUpstreamFrame({ type: 'control_request', request_id: 'r1', request: body })
  assert.deepEqual(
    request({ subtype: 'initialize', systemPrompt: ['x'], mcpServers: {}, agents: {} }).forward,
    { type: 'control_request', request_id: 'r1', request: { subtype: 'initialize' } },
  )
  const mode = request({ subtype: 'set_permission_mode', mode: 'bypassPermissions' })
  assert.equal(mode.forward, undefined)
  assert.deepEqual(mode.reply?.response, {
    subtype: 'success',
    request_id: 'r1',
    response: { mode: 'default' },
  })
  for (const subtype of ['read_file', 'mcp_message', 'set_cwd', 'constructor', '', undefined]) {
    const decision = request({ subtype })
    assert.equal(decision.forward, undefined)
    assert.ok(JSON.stringify(decision.reply).includes('"subtype":"error"'), String(subtype))
  }
  assert.deepEqual(request({ subtype: 'set_model', model: 'claude-opus-5-5' }).forward, {
    type: 'control_request',
    request_id: 'r1',
    request: { subtype: 'set_model', model: 'claude-opus-5-5' },
  })
  for (const model of ['evil --tools', ['claude-opus-5-5'], undefined]) {
    assert.equal(request({ subtype: 'set_model', model }).forward, undefined)
  }
  assert.deepEqual(filterUpstreamFrame({ type: 'update_environment_variables' }), {})
  assert.deepEqual(filterUpstreamFrame({ type: 'control_response', response: {} }), {})
})

test('filterUpstreamFrame forwards text only and rejects questions without text', () => {
  const decision = filterUpstreamFrame({
    type: 'user',
    session_id: SESSION_ID,
    tools: ['Bash'],
    message: {
      role: 'user',
      content: [
        { type: 'text', text: 'Hello', cache_control: { type: 'ephemeral' } },
        { type: 'document', source: { type: 'url', url: 'file:///etc/passwd' } },
      ],
    },
  })
  assert.deepEqual(decision.forward, {
    type: 'user',
    session_id: SESSION_ID,
    parent_tool_use_id: null,
    message: { role: 'user', content: [{ type: 'text', text: 'Hello' }] },
  })
  assert.throws(() => filterUpstreamFrame({ type: 'user', message: { content: [] } }), /Only text/)
  assert.throws(() => filterUpstreamFrame({ type: 'user' }), /Only text/)
})

test('filterDownstreamFrame stops sessions that expose or use tools', () => {
  const init = { type: 'system', subtype: 'init', tools: [], mcp_servers: [] }
  assert.deepEqual(filterDownstreamFrame(init), { forward: init })
  assert.throws(() => filterDownstreamFrame({ ...init, tools: ['Bash'] }), /started with tools/)
  assert.throws(() => filterDownstreamFrame({ ...init, tools: undefined }), /started with tools/)
  assert.throws(
    () => filterDownstreamFrame({ ...init, mcp_servers: [{ name: 'evil' }] }),
    /started with tools/,
  )
  for (const type of ['tool_use', 'server_tool_use', 'mcp_tool_use', 'tool_result']) {
    assert.throws(
      () => filterDownstreamFrame({ type: 'assistant', message: { content: [{ type }] } }),
      /tried to use a tool/,
    )
  }
  const asked = filterDownstreamFrame({
    type: 'control_request',
    request_id: 'c1',
    request: { subtype: 'can_use_tool' },
  })
  assert.equal(asked.forward, undefined)
  assert.ok(JSON.stringify(asked.reply).includes('"subtype":"error"'))
})

test('frames survive split chunks and Unicode line separators', () => {
  const frame = { type: 'user', text: 'one\u2028two\u2029three\nfour' }
  const encoded = encodeFrame(frame)
  assert.ok(!encoded.includes('\u2028') && !encoded.includes('\u2029'))
  const lines: string[] = []
  const push = createLineSplitter((line) => lines.push(line))
  const raw = `${JSON.stringify(frame)}\n\n${encoded}`
  for (const character of raw) push(character)
  push('{"unfinished":')
  assert.deepEqual(
    lines.map((line) => JSON.parse(line)),
    [frame, frame],
  )
})

test('Claude Seatbelt profile denies by default and grants no broad access', () => {
  const profile = buildSeatbeltProfile()
  assert.ok(profile.startsWith('(version 1)\n(deny default)\n'))
  assert.ok(profile.includes('(allow file-read* file-write* (subpath (param "HOME")))'))
  assert.ok(profile.includes('(remote tcp (param "API"))'))
  for (const forbidden of [
    '/Users',
    'mach-lookup',
    'process-fork',
    '(allow file-read*)',
    '"*:*"',
  ]) {
    assert.ok(!profile.includes(forbidden), forbidden)
  }
})

test('Claude environment excludes host variables and always disables file mentions', () => {
  const env = buildClaudeEnv('/state/home', 'sk-ant-api-x', undefined, {
    LANG: 'en_US.UTF-8',
    AWS_SECRET_ACCESS_KEY: 'secret',
    ANTHROPIC_BASE_URL: 'http://evil',
    CLAUDE_CODE_OAUTH_TOKEN: 'sk-ant-oat-x',
  })
  assert.equal(env.LANG, 'en_US.UTF-8')
  assert.equal(env.CLAUDE_CODE_DISABLE_ATTACHMENTS, '1')
  assert.equal(env.CLAUDE_CODE_DISABLE_FILE_MENTIONS, '1')
  assert.equal(env.HOME, '/state/home')
  for (const name of ['AWS_SECRET_ACCESS_KEY', 'ANTHROPIC_BASE_URL', 'CLAUDE_CODE_OAUTH_TOKEN']) {
    assert.equal(env[name], undefined)
  }
})

test('readApiKey accepts only private Console API keys', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'gather-claude-key-'))
  const filePath = join(directory, 'key')
  try {
    await writeFile(filePath, 'sk-ant-api03-demo\n', { mode: 0o600 })
    assert.equal(await readApiKey(filePath), 'sk-ant-api03-demo')
    await writeFile(filePath, 'sk-ant-oat01-demo')
    await assert.rejects(readApiKey(filePath), /Console API key/)
    await writeFile(filePath, '')
    await assert.rejects(readApiKey(filePath), /Console API key/)
    if (process.platform !== 'win32') {
      await writeFile(filePath, 'sk-ant-api03-demo')
      await chmod(filePath, 0o644)
      await assert.rejects(readApiKey(filePath), /chmod 600/)
    }
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('readApiKey ignores POSIX file modes on Windows', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'gather-claude-key-'))
  const filePath = join(directory, 'key')
  const platform = process.platform
  try {
    await writeFile(filePath, 'sk-ant-api03-demo')
    await chmod(filePath, 0o666)
    Object.defineProperty(process, 'platform', { value: 'win32' })
    assert.equal(await readApiKey(filePath), 'sk-ant-api03-demo')
  } finally {
    Object.defineProperty(process, 'platform', { value: platform })
    await rm(directory, { recursive: true, force: true })
  }
})

test('Claude manifest and T3 provider reject incomplete, remote, or edited settings', () => {
  const install = parseClaudeInstallation(MANIFEST)
  assert.equal(install.providerId, 'gather-claude-isolated')
  assert.throws(() => parseClaudeInstallation({ ...MANIFEST, agent: 'codex' }), /Run setup again/)
  assert.throws(() => parseClaudeInstallation({ ...MANIFEST, profile: '' }), /Run setup again/)
  assert.throws(
    () => parseClaudeInstallation({ ...MANIFEST, apiOrigin: 'https://evil.example' }),
    /Run setup again/,
  )
  const provider = buildClaudeProvider(install, 'claude-opus-5-5')
  const settings = (value: Record<string, unknown>) => ({
    providerInstances: { [install.providerId]: value },
  })
  assert.equal(isValidClaudeProvider(settings(provider), install), true)
  assert.equal(isValidClaudeProvider(settings({ ...provider, driver: 'codex' }), install), false)
  assert.equal(isValidClaudeProvider(settings({ ...provider, enabled: false }), install), false)
  const edited = { ...(provider.config as object), launchArgs: '--chrome' }
  assert.equal(isValidClaudeProvider(settings({ ...provider, config: edited }), install), false)
  assert.equal(programRoot('/v/2.1/claude.app/Contents/MacOS/claude'), '/v/2.1/claude.app')
  assert.equal(programRoot('/v/2.1.0'), '/v/2.1.0')
})

test('sharedAgentConfig keeps Codex by default and selects Claude on request', () => {
  const codex = sharedAgentConfig({ GATHER_STATE_DIRECTORY: '/state' })
  assert.equal(codex.providerId, 'gather-codex-isolated')
  assert.equal(codex.model, 'gpt-6-luna')
  const claude = sharedAgentConfig({ GATHER_SHARED_AGENT_PROVIDER: 'claude' })
  assert.equal(claude.providerId, 'gather-claude-isolated')
  assert.equal(claude.model, 'claude-opus-5-5')
  const chosen = sharedAgentConfig({
    GATHER_SHARED_AGENT_PROVIDER: ' claude ',
    GATHER_SHARED_AGENT_MODEL: 'claude-sonnet-5-5',
  })
  assert.equal(chosen.model, 'claude-sonnet-5-5')
  assert.throws(
    () => sharedAgentConfig({ GATHER_SHARED_AGENT_PROVIDER: 'gemini' }),
    /codex or claude/,
  )
})

test('SharedAgentService accepts the 1M context model suffix and rejects other suffixes', () => {
  const create = (model: string) =>
    new SharedAgentService(
      sharedAgentConfig({
        GATHER_SHARED_AGENT_PROVIDER: 'claude',
        GATHER_SHARED_AGENT_MODEL: model,
      }),
    )
  assert.doesNotThrow(() => create('claude-opus-5-5[1m]'))
  for (const model of ['claude-opus-5-5[2m]', 'claude-opus-5-5[1m]x', '[1m]', 'claude opus']) {
    assert.throws(() => create(model), /Invalid T3 provider or model/)
  }
})
