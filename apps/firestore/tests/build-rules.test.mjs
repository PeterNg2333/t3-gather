import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  buildRules,
  hashEmail,
  parseAllowlist,
  renderDatabaseRules,
  renderFirestoreRules,
} from '#build-rules'

const PACKAGE_DIR = join(dirname(fileURLToPath(import.meta.url)), '..')
const TEMPLATES = ['firestore.rules.tmpl', 'database.rules.tmpl.json', 'allowlist.example.json']
const COMPANY = { domain: 'acme.dev', emails: ['Bob@Acme.dev', 'alice@acme.dev'] }

describe('parseAllowlist', () => {
  it('lowercases, trims, and sorts emails', () => {
    assert.deepEqual(parseAllowlist({ ...COMPANY, emails: [' Bob@Acme.dev ', 'alice@acme.dev'] }), {
      domain: 'acme.dev',
      emails: ['alice@acme.dev', 'bob@acme.dev'],
    })
  })

  it('infers the domain from the first email', () => {
    assert.equal(parseAllowlist({ emails: ['a@acme.dev'] }).domain, 'acme.dev')
  })

  it('reports every problem at once', () => {
    assert.throws(
      () =>
        parseAllowlist({
          domain: 'acme.dev',
          emails: ['a@acme.dev', 'a@acme.dev', 'x@evil.dev', "o'brien@acme.dev"],
        }),
      (error) =>
        error.message.includes('"a@acme.dev" is listed twice') &&
        error.message.includes('"x@evil.dev" is not a valid @acme.dev address') &&
        error.message.includes(`"o'brien@acme.dev" is not a valid`),
    )
  })

  it('rejects an empty list', () => {
    assert.throws(() => parseAllowlist({ domain: 'acme.dev', emails: [] }), /at least one/)
  })

  it('allows example.com only in emulator mode', () => {
    const example = { domain: 'example.com', emails: ['alice@example.com'] }
    assert.throws(() => parseAllowlist(example), /only with --emulator/)
    assert.equal(parseAllowlist(example, { emulator: true }).emails.length, 1)
  })
})

describe('renderers', () => {
  it('writes lowercase SHA-256 hashes and no plaintext emails into Firestore rules', () => {
    const rules = renderFirestoreRules('x in {{ALLOWED_EMAIL_HASHES}};', ['alice@acme.dev'])
    const expected = createHash('sha256').update('alice@acme.dev').digest('hex')
    assert.equal(rules, `x in ['${expected}'];`)
    assert.equal(hashEmail('alice@acme.dev'), expected)
    assert.match(expected, /^[0-9a-f]{64}$/)
    assert.ok(!rules.includes('alice'))
  })

  it('expands every RTDB placeholder into valid JSON', () => {
    const template = JSON.stringify({
      rules: { '.read': '{{RTDB_ALLOWED}}', a: { '.write': 'x && {{RTDB_ALLOWED}}' } },
    })
    const rules = JSON.parse(renderDatabaseRules(template, ['a@acme.dev', 'b@acme.dev']))
    assert.match(rules.rules['.read'], /email_verified === true/)
    assert.match(rules.rules.a['.write'], /^x && auth != null .*'b@acme.dev'\)$/)
  })

  it('fails when a template has no placeholder', () => {
    assert.throws(() => renderFirestoreRules('nothing here', ['a@acme.dev']), /missing/)
  })
})

describe('buildRules', () => {
  let rootDir

  beforeEach(() => {
    rootDir = mkdtempSync(join(tmpdir(), 'build-rules-'))
    TEMPLATES.forEach((name) => copyFileSync(join(PACKAGE_DIR, name), join(rootDir, name)))
  })

  afterEach(() => rmSync(rootDir, { recursive: true, force: true }))

  const generated = (name) => readFileSync(join(rootDir, '.generated', name), 'utf8')

  it('prefers ALLOWLIST_EMAILS over local files', () => {
    writeFileSync(join(rootDir, 'allowlist.local.json'), JSON.stringify(COMPANY))
    const env = { ALLOWLIST_EMAILS: 'carol@acme.dev, dave@acme.dev\nerin@acme.dev;sam@acme.dev' }
    const result = buildRules({ env, argv: [], rootDir })
    assert.deepEqual([result.origin, result.count], ['ALLOWLIST_EMAILS', 4])
    assert.match(generated('database.rules.json'), /carol@acme.dev/)
  })

  it('uses allowlist.local.json before the example', () => {
    writeFileSync(join(rootDir, 'allowlist.local.json'), JSON.stringify(COMPANY))
    assert.equal(
      buildRules({ env: {}, argv: ['--emulator'], rootDir }).origin,
      'allowlist.local.json',
    )
  })

  it('falls back to the example only in emulator mode', () => {
    assert.throws(() => buildRules({ env: {}, argv: [], rootDir }), /No allowlist found/)
    const result = buildRules({ env: {}, argv: ['--emulator'], rootDir })
    assert.deepEqual([result.origin, result.emulator], ['allowlist.example.json', true])
    assert.match(generated('firestore.rules'), /hashing\.sha256/)
    assert.doesNotMatch(generated('firestore.rules'), /\{\{/)
  })
})
