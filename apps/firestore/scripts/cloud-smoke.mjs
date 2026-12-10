import assert from 'node:assert/strict'

const { FIREBASE_PROJECT_ID, FIREBASE_DATABASE_URL, HOSTING_URL, GITHUB_RELEASE_SHA } = process.env
assert.match(FIREBASE_PROJECT_ID ?? '', /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/, 'Set FIREBASE_PROJECT_ID')
const hostingUrl = new URL(HOSTING_URL ?? `https://${FIREBASE_PROJECT_ID}.web.app`)
const databaseUrl = new URL(FIREBASE_DATABASE_URL ?? '')
assert.equal(hostingUrl.protocol, 'https:')
assert.equal(databaseUrl.protocol, 'https:')

const request = (url) => fetch(url, { signal: AbortSignal.timeout(20_000), redirect: 'error' })
const hosting = await request(hostingUrl)
assert.equal(hosting.status, 200, 'Hosting must serve the application')
assert.match(hosting.headers.get('content-type') ?? '', /text\/html/)
for (const [name, pattern] of [
  ['content-security-policy', /default-src 'self'/],
  ['strict-transport-security', /max-age=\d+/],
  ['cross-origin-opener-policy', /^same-origin-allow-popups$/],
  ['x-content-type-options', /^nosniff$/],
]) {
  assert.match(hosting.headers.get(name) ?? '', pattern, `Missing or invalid ${name}`)
}

if (GITHUB_RELEASE_SHA) {
  assert.match(GITHUB_RELEASE_SHA, /^[a-f0-9]{40}$/, 'Expected a full release commit SHA')
  const version = await request(new URL('/version.json', hostingUrl))
  assert.equal(version.status, 200, 'Hosting must serve the build version')
  const published = await version.json()
  assert.equal(published.commit, GITHUB_RELEASE_SHA, 'Hosting must serve the deployed commit')
  assert.ok(published.id?.startsWith(`${GITHUB_RELEASE_SHA.slice(0, 12)}-`))
}

for (const [name, url] of [
  [
    'Firestore',
    `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents/members`,
  ],
  ['RTDB', new URL('/status.json', databaseUrl)],
  ['RTDB roster', new URL('/roster.json', databaseUrl)],
]) {
  const response = await request(url)
  assert.ok(
    [401, 403].includes(response.status),
    `${name} must reject unauthenticated access (received ${response.status})`,
  )
}
console.log(
  'Cloud smoke passed: Hosting, security headers, release identity when supplied, and unauthenticated database rejection',
)
