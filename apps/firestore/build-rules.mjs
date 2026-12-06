import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const RULES_BUILD = {
  exampleDomain: 'example.com',
  emulatorFlag: '--emulator',
  maxEmails: 100,
  emailPattern: /^[a-z0-9._%+-]+@([a-z0-9-]+(?:\.[a-z0-9-]+)+)$/,
  emailSeparator: /[\s,;]+/,
  placeholders: {
    hashes: '{{ALLOWED_EMAIL_HASHES}}',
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
  if (env.ALLOWLIST_EMAILS?.trim()) {
    return {
      origin: 'ALLOWLIST_EMAILS',
      allowlist: {
        domain: env.ALLOWLIST_DOMAIN,
        emails: env.ALLOWLIST_EMAILS.split(RULES_BUILD.emailSeparator).filter(Boolean),
      },
    }
  }
  const { local, example } = RULES_BUILD.files
  const candidates = emulator ? [local, example] : [local]
  const file = candidates.map((name) => join(rootDir, name)).find((path) => existsSync(path))
  if (!file) {
    throw new Error(`No allowlist found: set ALLOWLIST_EMAILS or create ${local}`)
  }
  return { origin: basename(file), allowlist: JSON.parse(readFileSync(file, 'utf8')) }
}

/* @bypass maintainable/single-use-helper -- Lists every problem at once while keeping parseAllowlist under the complexity limit. */
const findAllowlistProblems = (emails, domain, emulator) =>
  [
    emails.length === 0 && 'emails must list at least one address',
    emails.length > RULES_BUILD.maxEmails &&
      `emails must list at most ${RULES_BUILD.maxEmails} addresses`,
    !emulator &&
      domain === RULES_BUILD.exampleDomain &&
      `${RULES_BUILD.exampleDomain} is allowed only with ${RULES_BUILD.emulatorFlag}`,
    ...emails
      .filter((email) => email.match(RULES_BUILD.emailPattern)?.[1] !== domain)
      .map((email) => `"${email}" is not a valid @${domain} address`),
    ...emails
      .filter((email, index) => emails.indexOf(email) !== index)
      .map((email) => `"${email}" is listed twice`),
  ].filter(Boolean)

const parseAllowlist = (input, { emulator = false } = {}) => {
  const emails = Array.isArray(input?.emails)
    ? input.emails.map((email) => String(email).trim().toLowerCase())
    : []
  const domain = String(input?.domain ?? emails[0]?.split('@')[1] ?? '')
    .trim()
    .toLowerCase()
  const problems = findAllowlistProblems(emails, domain, emulator)
  if (problems.length > 0) {
    throw new Error(`Invalid allowlist:\n- ${problems.join('\n- ')}`)
  }
  return { domain, emails: [...emails].sort() }
}

const hashEmail = (email) => createHash('sha256').update(email, 'utf8').digest('hex')

const fillPlaceholder = (template, placeholder, value) => {
  if (!template.includes(placeholder)) {
    throw new Error(`Template is missing ${placeholder}`)
  }
  return template.replaceAll(placeholder, value)
}

const renderFirestoreRules = (template, emails) =>
  fillPlaceholder(
    template,
    RULES_BUILD.placeholders.hashes,
    `[${emails.map((email) => `'${hashEmail(email)}'`).join(', ')}]`,
  )

const renderDatabaseRules = (template, emails) => {
  const emailChecks = emails
    .map((email) => `auth.token.email.toLowerCase() === '${email}'`)
    .join(' || ')
  const allowed = [
    'auth != null',
    'auth.token.email_verified === true',
    "auth.token.firebase.sign_in_provider === 'google.com'",
    `(${emailChecks})`,
  ].join(' && ')
  const rules = JSON.parse(fillPlaceholder(template, RULES_BUILD.placeholders.rtdb, allowed))
  return `${JSON.stringify(rules, null, 2)}\n`
}

const buildRules = ({ env = process.env, argv = process.argv, rootDir = ROOT_DIR } = {}) => {
  const emulator = argv.includes(RULES_BUILD.emulatorFlag)
  const { files } = RULES_BUILD
  const source = resolveAllowlistSource({ env, emulator, rootDir })
  const { emails } = parseAllowlist(source.allowlist, { emulator })
  const outDir = join(rootDir, files.outDir)
  const readTemplate = (name) => readFileSync(join(rootDir, name), 'utf8')
  mkdirSync(outDir, { recursive: true })
  writeFileSync(
    join(outDir, files.firestoreOut),
    renderFirestoreRules(readTemplate(files.firestoreTemplate), emails),
  )
  writeFileSync(
    join(outDir, files.databaseOut),
    renderDatabaseRules(readTemplate(files.databaseTemplate), emails),
  )
  return { origin: source.origin, count: emails.length, emulator, outDir }
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  try {
    const { origin, count, emulator } = buildRules()
    const mode = emulator ? 'emulator' : 'deploy'
    console.log(`Generated ${mode} rules for ${count} allowlisted emails from ${origin}`)
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  }
}

export { buildRules, hashEmail, parseAllowlist, renderDatabaseRules, renderFirestoreRules }
