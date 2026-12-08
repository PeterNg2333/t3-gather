import assert from 'node:assert/strict'
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { test } from 'node:test'
import { runT3 } from '#t3-cli'

const posix = process.platform !== 'win32'

const withFakeT3 = async <T>(script: string, run: (dir: string) => Promise<T>): Promise<T> => {
  const dir = await mkdtemp(join(tmpdir(), 'fake-t3-'))
  const previous = process.env.PATH
  await writeFile(join(dir, 't3'), `#!/bin/sh\n${script}\n`)
  await chmod(join(dir, 't3'), 0o755)
  process.env.PATH = `${dir}${delimiter}${previous}`
  process.env.FAKE_T3_LOG = join(dir, 'log.txt')
  try {
    return await run(dir)
  } finally {
    process.env.PATH = previous
    delete process.env.FAKE_T3_LOG
    await rm(dir, { recursive: true, force: true })
  }
}

test('passes arguments and stdin to t3 and parses its JSON stdout', { skip: !posix }, async () => {
  await withFakeT3(
    'printf "%s\\n" "$@" > "$FAKE_T3_LOG"; cat >> "$FAKE_T3_LOG"; echo \'{"status":"completed","output":{"ok":true}}\'',
    async (dir) => {
      const result = await runT3({
        args: ['thread', 'start', '--json', 'project', '-'],
        input: 'hello <world>',
        timeoutMs: 5000,
        signal: new AbortController().signal,
      })
      assert.deepEqual(result, { status: 'completed', output: { ok: true } })
      const log = await readFile(join(dir, 'log.txt'), 'utf8')
      assert.match(log, /thread\nstart\n--json\nproject\n-\n/)
      assert.match(log, /hello <world>/)
    },
  )
})

test(
  'exit code 2 means T3 is waiting for input, other failures are unavailable',
  { skip: !posix },
  async () => {
    const options = { args: [], input: '', timeoutMs: 5000, signal: new AbortController().signal }
    const large = { ...options, input: 'x'.repeat(1024 * 1024) }
    await withFakeT3('exit 2', () => assert.rejects(runT3(large), /T3_NEEDS_INPUT/))
    await withFakeT3('exit 2', () => assert.rejects(runT3(options), /T3_NEEDS_INPUT/))
    await withFakeT3('exit 1', () => assert.rejects(runT3(options), /T3_UNAVAILABLE/))
  },
)

test('non-JSON output is an incomplete reply', { skip: !posix }, async () => {
  await withFakeT3('echo not json', () =>
    assert.rejects(
      runT3({ args: [], input: '', timeoutMs: 5000, signal: new AbortController().signal }),
      /T3_INCOMPLETE/,
    ),
  )
})

test('abort stops a running t3 and reports CANCELLED', { skip: !posix }, async () => {
  await withFakeT3('sleep 5', async () => {
    const controller = new AbortController()
    const running = runT3({ args: [], input: '', timeoutMs: 10000, signal: controller.signal })
    setTimeout(() => controller.abort(), 100)
    await assert.rejects(running, /CANCELLED/)
  })
})

test('a hung t3 is stopped by the timeout', { skip: !posix }, async () => {
  await withFakeT3('sleep 5', () =>
    assert.rejects(
      runT3({ args: [], input: '', timeoutMs: 200, signal: new AbortController().signal }),
      /T3_UNAVAILABLE/,
    ),
  )
})
