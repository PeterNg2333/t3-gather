import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const RULES_BUILD = {
  exampleSuffix: '@example.com',
  emulatorFlag: '--emulator',
  maxEmails: 100,
  maxDomains: 20,
  emailPattern: /^[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/,
  domainPattern: /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/,
  emailSeparator: /[\s,;]+/,
  placeholders: {
    hashes: '{{ALLOWED_EMAIL_HASHES}}',
    domains: '{{ALLOWED_DOMAINS}}',
    rtdb: '{{RTDB_ALLOWED}}',
  },
  files: {
    example: 'allowlist.example.json',
    local: 'allowlist.local.json',
    firestoreTemplate: 'firestore.rules.tmpl',
    databaseTemplate: 'database.rules.tmpl.json',
    outDir: '.generated',
    firestoreOut: 'firestore.rules',
    databaseOut: 'database.rules.json',
  },
}

const ROOT_DIR = dirname(fileURLToPath(import.meta.url))

/* @bypass maintainable/single-use-helper -- Source precedence is one policy; buildRules stays a linear pipeline. */
const resolveAllowlistSource = ({ env, emulator, rootDir }) => {
  if (emulator) {
    return {
      origin: RULES_BUILD.files.example,
      allowlist: JSON.parse(readFileSync(join(rootDir, RULES_BUILD.files.example), 'utf8')),
    }
  }
  if (env.ALLOWLIST_EMAILS?.trim() || env.ALLOWLIST_DOMAINS?.trim()) {
    return {
      origin: 'environment',
      allowlist: {
        emails: (env.ALLOWLIST_EMAILS ?? '').split(RULES_BUILD.emailSeparator).filter(Boolean),
        domains: (env.ALLOWLIST_DOMAINS ?? '').split(RULES_BUILD.emailSeparator).filter(Boolean),
      },
    }
  }
  const { local } = RULES_BUILD.files
  const file = join(rootDir, local)
  if (!existsSync(file)) {
    throw new Error(`No allowlist found: set ALLOWLIST_EMAILS or create ${local}`)
  }
  return { origin: basename(file), allowlist: JSON.parse(readFileSync(file, 'utf8')) }
}

/* @bypass maintainable/single-use-helper -- Lists every problem at once while keeping parseAllowlist under the complexity limit. */
const findAllowlistProblems = (emails, domains, emulator) =>
  [
    emails.length + domains.length === 0 && 'emails or domains must list at least one entry',
    emails.length > RULES_BUILD.maxEmails &&
      `emails must list at most ${RULES_BUILD.maxEmails} addresses`,
    ...emails
      .filter((email) => !RULES_BUILD.emailPattern.test(email))
      .map((email) => `"${email}" is not a valid email address`),
    ...emails
      .filter((email) => !emulator && email.endsWith(RULES_BUILD.exampleSuffix))
      .map((email) => `"${email}" is allowed only with ${RULES_BUILD.emulatorFlag}`),
    ...emails
      .filter((email, index) => emails.indexOf(email) !== index)
      .map((email) => `"${email}" is listed twice`),
    domains.length > RULES_BUILD.maxDomains &&
      `domains must list at most ${RULES_BUILD.maxDomains} entries`,
    ...domains
      .filter((domain) => !RULES_BUILD.domainPattern.test(domain))
      .map((domain) => `"${domain}" is not a valid domain`),
    ...domains
      .filter(
        (domain) => !emulator && (domain === 'example.com' || domain.endsWith('.example.com')),
      )
      .map((domain) => `"${domain}" is allowed only with ${RULES_BUILD.emulatorFlag}`),
    ...domains
      .filter((domain, index) => domains.indexOf(domain) !== index)
      .map((domain) => `"${domain}" is listed twice`),
  ].filter(Boolean)

const parseAllowlist = (input, { emulator = false } = {}) => {
  const emails = Array.isArray(input?.emails)
    ? input.emails.map((email) => String(email).trim().toLowerCase())
    : []
  const domains = Array.isArray(input?.domains)
    ? input.domains.map((domain) => String(domain).trim().toLowerCase())
    : []
  const problems = findAllowlistProblems(emails, domains, emulator)
  if (problems.length > 0) {
    throw new Error(`Invalid allowlist:\n- ${problems.join('\n- ')}`)
  }
  return { emails: [...emails].sort(), domains: [...domains].sort() }
}

const hashEmail = (email) => createHash('sha256').update(email, 'utf8').digest('hex')

const fillPlaceholder = (template, placeholder, value) => {
  if (!template.includes(placeholder)) {
    throw new Error(`Template is missing ${placeholder}`)
  }
  return template.replaceAll(placeholder, value)
}

const renderFirestoreRules = (template, emails, domains = []) => {
  const withHashes = fillPlaceholder(
    template,
    RULES_BUILD.placeholders.hashes,
    `[${emails.map((email) => `'${hashEmail(email)}'`).join(', ')}]`,
  )
  return fillPlaceholder(withHashes, RULES_BUILD.placeholders.domains, JSON.stringify(domains))
}

const renderDatabaseRules = (template, emails, domains = []) => {
  const emailChecks = emails.map((email) => `auth.token.email.toLowerCase() === '${email}'`)
  const domainChecks = domains.map(
    (domain) =>
      `auth.token.email.toLowerCase().matches(/^[^@]+@${domain.replaceAll('.', '[.]')}$/)`,
  )
  const accountChecks = [...emailChecks, ...domainChecks].join(' || ')
  const allowed = [
    'auth != null',
    'auth.token.email_verified === true',
    "auth.token.firebase.sign_in_provider === 'google.com'",
    `(${accountChecks})`,
  ].join(' && ')
  const rules = JSON.parse(fillPlaceholder(template, RULES_BUILD.placeholders.rtdb, allowed))
  return `${JSON.stringify(rules, null, 2)}\n`
}

const buildRules = ({ env = process.env, argv = process.argv, rootDir = ROOT_DIR } = {}) => {
  const emulator = argv.includes(RULES_BUILD.emulatorFlag)
  const { files } = RULES_BUILD
  const source = resolveAllowlistSource({ env, emulator, rootDir })
  const { emails, domains } = parseAllowlist(source.allowlist, { emulator })
  const outDir = join(rootDir, files.outDir)
  const readTemplate = (name) => readFileSync(join(rootDir, name), 'utf8')
  mkdirSync(outDir, { recursive: true })
  writeFileSync(
    join(outDir, files.firestoreOut),
    renderFirestoreRules(readTemplate(files.firestoreTemplate), emails, domains),
  )
  writeFileSync(
    join(outDir, files.databaseOut),
    renderDatabaseRules(readTemplate(files.databaseTemplate), emails, domains),
  )
  return {
    origin: source.origin,
    count: emails.length,
    domainCount: domains.length,
    emulator,
    outDir,
  }
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  try {
    const { origin, count, domainCount, emulator } = buildRules()
    const mode = emulator ? 'emulator' : 'deploy'
    console.log(
      `Generated ${mode} rules for ${count} emails and ${domainCount} domains from ${origin}`,
    )
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  }
}

export { buildRules, hashEmail, parseAllowlist, renderDatabaseRules, renderFirestoreRules }
