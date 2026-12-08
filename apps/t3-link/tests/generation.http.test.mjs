import assert from 'node:assert/strict'
import { request } from 'node:http'
import { test } from 'node:test'
import { APP_ORIGINS } from '#constants'
import { GenerationService } from '#gen'
import { createLinkServer } from '#http'

const connection = { sample: async () => ({ active: true, at: 1 }) }
const completed = async () => ({ status: 'completed', output: { v: 1 } })

const withServer = async (run, generation) => {
  const server = createLinkServer({ connection, generation })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const send = (path, { method = 'GET', headers = {}, body = '' } = {}) =>
    new Promise((resolve, reject) => {
      const req = request(
        {
          hostname: '127.0.0.1',
          port: server.address().port,
          path,
          method,
          headers: { Host: '127.0.0.1:17879', Origin: APP_ORIGINS[0], ...headers },
        },
        (response) => {
          let text = ''
          response.setEncoding('utf8')
          response.on('data', (chunk) => (text += chunk))
          response.on('end', () =>
            resolve({ status: response.statusCode, text, headers: response.headers }),
          )
        },
      )
      req.on('error', reject)
      req.end(body)
    })
  try {
    await run(send)
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
}

const service = (config = { project: '/p' }, run = completed) =>
  new GenerationService(config, {
    template: '{{PROMPT}}',
    schemas: { effect: '/s.json' },
    run,
  })
const post = (body, headers = {}) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...headers },
  body: typeof body === 'string' ? body : JSON.stringify(body),
})
const valid = { id: 'effect-1234', kind: 'effect', prompt: 'snow', attempt: 1 }

test('GET /gen/config reports availability and works without a configured service', async () => {
  await withServer(async (send) => {
    const response = await send('/gen/config')
    assert.equal(response.status, 200)
    assert.deepEqual(JSON.parse(response.text), { protocol: 1, effect: true, skill: false })
  }, service())
  await withServer(async (send) => {
    assert.deepEqual(JSON.parse((await send('/gen/config')).text), {
      protocol: 1,
      effect: false,
      skill: false,
    })
    assert.equal((await send('/gen/ask', post(valid))).status, 503)
  })
})

test('POST /gen/ask returns the payload and rejects unsafe requests', async () => {
  await withServer(async (send) => {
    const ok = await send('/gen/ask', post(valid))
    assert.equal(ok.status, 200)
    assert.deepEqual(JSON.parse(ok.text), { id: valid.id, kind: 'effect', payload: { v: 1 } })
    assert.equal((await send('/gen/ask', post('not json'))).status, 400)
    assert.equal(
      (await send('/gen/ask', post({ ...valid, id: 'other-1234', extra: 1 }))).status,
      400,
    )
    assert.equal(
      (await send('/gen/ask', post(JSON.stringify({ ...valid, prompt: 'x'.repeat(5000) })))).status,
      413,
    )
    assert.equal(
      (
        await send('/gen/ask', {
          method: 'POST',
          body: '{}',
          headers: { 'Content-Type': 'text/plain' },
        })
      ).status,
      415,
    )
    assert.equal((await send('/gen/ask', { method: 'GET' })).status, 405)
    assert.equal(
      (await send('/gen/ask', post(valid, { Origin: 'https://evil.example' }))).status,
      403,
    )
    assert.equal((await send('/gen/ask', post(valid, { Host: 'evil.example' }))).status, 403)
  }, service())
})

test('helper failures map to stable error codes without leaking details', async () => {
  await withServer(
    async (send) => {
      const response = await send('/gen/ask', post(valid))
      assert.equal(response.status, 503)
      assert.deepEqual(JSON.parse(response.text), { error: 'T3_NEEDS_INPUT' })
    },
    service({ project: '/p' }, async () => {
      throw new Error('T3_NEEDS_INPUT')
    }),
  )
})
