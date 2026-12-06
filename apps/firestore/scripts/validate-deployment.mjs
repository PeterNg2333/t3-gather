import assert from 'node:assert/strict'

for (const name of [
  'FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_DATABASE_URL',
]) {
  assert.ok(process.env[name]?.trim(), `${name} is not configured`)
}
assert.ok(
  process.env.ALLOWLIST_EMAILS?.trim() || process.env.ALLOWLIST_DOMAINS?.trim(),
  'ALLOWLIST_EMAILS or ALLOWLIST_DOMAINS is not configured',
)
assert.equal(process.env.VITE_FIREBASE_EMULATORS, 'false')
console.log('Deployment settings are configured')
