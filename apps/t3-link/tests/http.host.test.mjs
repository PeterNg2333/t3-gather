import assert from 'node:assert/strict'
import { request } from 'node:http'
import { test } from 'node:test'
import { APP_ORIGINS } from '#constants'
import { createLinkServer } from '#http'

const withServer = async (run, overrides = {}) => {
  const connection = {
    sample: async () => ({ active: true, at: 123, tokens: 'private', threads: ['private'] }),
    begin: async () => 'http://127.0.0.1:3773/authorize?state=test',
    approve: async (code, state) => code === 'code' && state === 'state',
    ...overrides,
  }
  const server = createLinkServer({ connection })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const send = (path = '/activity', headers = {}, method = 'GET') =>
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
          let body = ''
          response.setEncoding('utf8')
          response.on('data', (chunk) => {
            body += chunk
          })
          response.on('end', () =>
            resolve({ status: response.statusCode, headers: response.headers, body }),
          )
        },
      )
      req.on('error', reject)
      req.end()
    })
  try {
    await run(send)
  } finally {
    await new Promise((resolve) => server.close(resolve))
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
