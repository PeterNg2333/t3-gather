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
const TEAM = { emails: ['Bob@Acme.dev', 'alice@gmail.com'] }

describe('parseAllowlist', () => {
  it('lowercases, trims, and sorts emails across domains', () => {
    assert.deepEqual(parseAllowlist({ emails: [' Bob@Acme.dev ', 'alice@gmail.com'] }), {
      emails: ['alice@gmail.com', 'bob@acme.dev'],
      domains: [],
    })
  })

  it('reports every problem at once', () => {
    assert.throws(
      () => parseAllowlist({ emails: ['a@acme.dev', 'a@acme.dev', 'nope', "o'brien@acme.dev"] }),
      (error) =>
        error.message.includes('"a@acme.dev" is listed twice') &&
        error.message.includes('"nope" is not a valid email address') &&
        error.message.includes(`"o'brien@acme.dev" is not a valid`),
    )
  })

  it('rejects an empty list', () => {
    assert.throws(() => parseAllowlist({ emails: [] }), /at least one/)
  })

  it('allows example.com addresses only in emulator mode', () => {
    const example = { emails: ['alice@example.com'] }
    assert.throws(() => parseAllowlist(example), /only with --emulator/)
    assert.equal(parseAllowlist(example, { emulator: true }).emails.length, 1)
  })

  it('normalizes exact domains and accepts a domain-only policy', () => {
    assert.deepEqual(parseAllowlist({ domains: [' SetSailSoftware.COM '] }), {
      emails: [],
      domains: ['setsailsoftware.com'],
    })
  })

  it('rejects wildcards, malformed domains, duplicate domains, and production fixtures', () => {
    for (const domains of [
      ['*.company.dev'],
      ['company.dev/path'],
      ['-company.dev'],
      ['a.dev', 'A.dev'],
      ['team.example.com'],
    ]) {
      assert.throws(() => parseAllowlist({ domains }), /Invalid allowlist/)
    }
  })
})

describe('renderers', () => {
  it('writes lowercase SHA-256 hashes and no plaintext emails into Firestore rules', () => {
    const rules = renderFirestoreRules(
      'x in {{ALLOWED_EMAIL_HASHES}}; domains = {{ALLOWED_DOMAINS}};',
      ['alice@acme.dev'],
    )
    const expected = createHash('sha256').update('alice@acme.dev').digest('hex')
    assert.equal(rules, `x in ['${expected}']; domains = [];`)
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

  it('renders exact domain matching without suffix or regex injection', () => {
    const template = JSON.stringify({ rules: { '.read': '{{RTDB_ALLOWED}}' } })
    const condition = JSON.parse(renderDatabaseRules(template, [], ['company.dev'])).rules['.read']
    assert.match(condition, /\[\.\]/)
    assert.match(condition, /\^\[\^@\]\+@company\[\.\]dev\$/)
    assert.match(condition, /email_verified === true/)
    assert.match(condition, /sign_in_provider === 'google.com'/)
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
    writeFileSync(join(rootDir, 'allowlist.local.json'), JSON.stringify(TEAM))
    const env = { ALLOWLIST_EMAILS: 'carol@acme.dev, dave@acme.dev\nerin@acme.dev;sam@acme.dev' }
    const result = buildRules({ env, argv: [], rootDir })
    assert.deepEqual([result.origin, result.count], ['environment', 4])
    assert.match(generated('database.rules.json'), /carol@acme.dev/)
  })

  it('keeps emulator fixtures independent of production files and environment', () => {
    writeFileSync(join(rootDir, 'allowlist.local.json'), JSON.stringify(TEAM))
    assert.equal(
      buildRules({
        env: { ALLOWLIST_EMAILS: 'user@production.dev' },
        argv: ['--emulator'],
        rootDir,
      }).origin,
      'allowlist.example.json',
    )
    assert.doesNotMatch(generated('database.rules.json'), /production|gmail|acme/)
    assert.equal(buildRules({ env: {}, argv: [], rootDir }).origin, 'allowlist.local.json')
  })

  it('uses explicit deployment domains from the environment', () => {
    const result = buildRules({ env: { ALLOWLIST_DOMAINS: 'Company.dev' }, argv: [], rootDir })
    assert.equal(result.domainCount, 1)
    assert.match(generated('firestore.rules'), /company\.dev/)
  })

  it('falls back to the example only in emulator mode', () => {
    assert.throws(() => buildRules({ env: {}, argv: [], rootDir }), /No allowlist found/)
    const result = buildRules({ env: {}, argv: ['--emulator'], rootDir })
    assert.deepEqual([result.origin, result.emulator], ['allowlist.example.json', true])
    assert.match(generated('firestore.rules'), /hashing\.sha256/)
    assert.doesNotMatch(generated('firestore.rules'), /\{\{/)
  })
})
