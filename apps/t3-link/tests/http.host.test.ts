import assert from 'node:assert/strict'
import { request, type IncomingHttpHeaders } from 'node:http'
import { test } from 'node:test'
import { APP_ORIGINS } from '#constants'
import { createLinkServer, type LinkHostOptions } from '#http'
import type { QuestionAnswer, Questions } from '#types'

interface HttpReply {
  status: number | undefined
  headers: IncomingHttpHeaders
  body: string
}

type Send = (
  path?: string,
  headers?: Record<string, string>,
  method?: string,
  body?: string,
) => Promise<HttpReply>

const withServer = async (
  run: (send: Send) => Promise<void>,
  overrides: Partial<LinkHostOptions['connection']> = {},
  questions?: Questions,
) => {
  const connection: LinkHostOptions['connection'] = {
    sample: async () =>
      ({
        active: true,
        at: 123,
        tokens: 'private',
        threads: ['private'],
      }) as { active: boolean; at: number },
    begin: async () => 'http://127.0.0.1:3773/authorize?state=test',
    approve: async (code, state) => code === 'code' && state === 'state',
    ...overrides,
  }
  const server = createLinkServer({ connection, questions })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Server address unavailable')
  const send: Send = (path = '/activity', headers = {}, method = 'GET', body = '') =>
    new Promise((resolve, reject) => {
      const req = request(
        {
          hostname: '127.0.0.1',
          port: address.port,
          path,
          method,
          headers: { Host: '127.0.0.1:17879', Origin: APP_ORIGINS[0], ...headers },
        },
        (response) => {
          let text = ''
          response.setEncoding('utf8')
          response.on('data', (chunk: string) => {
            text += chunk
          })
          response.on('end', () =>
            resolve({ status: response.statusCode, headers: response.headers, body: text }),
          )
        },
      )
      req.on('error', reject)
      req.end(body)
    })
  try {
    await run(send)
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    )
  }
}

test('activity exposes only an aggregate and no-store CORS for the exact app origin', async () => {
  await withServer(async (send) => {
    const response = await send()
    assert.equal(response.status, 200)
    assert.deepEqual(JSON.parse(response.body), { active: true, at: 123 })
    assert.equal(response.headers['access-control-allow-origin'], APP_ORIGINS[0])
    assert.equal(response.headers['cache-control'], 'no-store')
  })
})

test('Q&A accepts exact-origin JSON and preserves Unicode without exposing configuration', async () => {
  let calls = 0
  await withServer(
    async (send) => {
      const body = JSON.stringify({ id: 'question-1', target: 'agent', text: '你好，東京 🌸' })
      const json = { 'Content-Type': 'application/json; charset=utf-8' }
      assert.deepEqual(JSON.parse((await send('/qa/config')).body), { t3: false, agent: true })
      assert.equal(
        (await send('/qa/ask', { ...json, Origin: 'https://evil.example' }, 'POST', body)).status,
        403,
      )
      assert.equal((await send('/qa/ask', { ...json, Origin: '' }, 'POST', body)).status, 403)
      assert.equal((await send('/qa/ask', {}, 'POST', body)).status, 415)
      assert.equal((await send('/qa/ask', json, 'POST', '{broken')).status, 400)
      assert.equal((await send('/qa/ask', json, 'POST', 'x'.repeat(16001))).status, 413)
      const response = await send('/qa/ask', json, 'POST', body)
      assert.equal(response.status, 200)
      assert.equal(JSON.parse(response.body).text, '你好，東京 🌸')
      assert.equal(calls, 1)
      const preflight = await send(
        '/qa/ask',
        { 'Access-Control-Request-Method': 'POST' },
        'OPTIONS',
      )
      assert.equal(preflight.status, 204)
      assert.equal(preflight.headers['access-control-allow-headers'], 'Content-Type')
    },
    {},
    {
      available: () => ({ t3: false, agent: true }),
      ask: async (input: unknown): Promise<QuestionAnswer> => {
        calls++
        const payload = input as { id: string; target: 'agent'; text: string }
        return { ...payload, provider: 'test' }
      },
    },
  )
})

test('DNS rebinding Hosts, hostile or missing Origins, and write methods are rejected', async () => {
  await withServer(async (send) => {
    assert.equal((await send('/activity', { Host: 'evil.example:17879' })).status, 403)
    assert.equal((await send('/activity', { Origin: 'https://evil.example' })).status, 403)
    assert.equal((await send('/activity', { Origin: '' })).status, 403)
    assert.equal((await send('/activity', {}, 'POST')).status, 405)
    assert.equal((await send('/authorize', { Origin: '', 'Sec-Fetch-Mode': 'cors' })).status, 403)
    const preflight = await send('/activity', { 'Access-Control-Request-Method': 'GET' }, 'OPTIONS')
    assert.equal(preflight.status, 204)
    assert.equal(preflight.headers['access-control-allow-private-network'], 'true')
  })
})

test('approval is explicit and failed callbacks never expose credentials', async () => {
  await withServer(async (send) => {
    const redirect = await send('/authorize', { Origin: '', 'Sec-Fetch-Mode': 'navigate' })
    assert.equal(redirect.status, 302)
    assert.equal(redirect.headers.location, 'http://127.0.0.1:3773/authorize?state=test')
    assert.equal(
      (
        await send('/oauth/callback?code=code&state=wrong', {
          Origin: '',
          'Sec-Fetch-Mode': 'navigate',
        })
      ).status,
      400,
    )
    assert.equal(
      (
        await send('/oauth/callback?code=code&state=state', {
          Origin: '',
          'Sec-Fetch-Mode': 'navigate',
        })
      ).status,
      200,
    )
  })
})

test('lost approval returns a generic 401 and connection errors return 503', async () => {
  await withServer(
    async (send) => {
      const response = await send()
      assert.equal(response.status, 401)
      assert.doesNotMatch(response.body, /private-token/)
    },
    {
      sample: async () => {
        throw Object.assign(new Error('private-token'), { status: 401 })
      },
    },
  )
  await withServer(
    async (send) => {
      assert.equal((await send()).status, 503)
    },
    {
      sample: async () => {
        throw new Error('internal detail')
      },
    },
  )
})
