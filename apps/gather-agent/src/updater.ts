import { createHash } from 'node:crypto'
import { mkdir, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  DEFAULT_GITHUB_API,
  DEFAULT_RELEASE_REPO,
  GATHER_AGENT_VERSION,
  MAX_UPDATE_BYTES,
  RELEASE_TAG_PREFIX,
  REPO_PATTERN,
  SEMVER_PATTERN,
  SHA256_PATTERN,
  SKILL_FILES,
  UPDATE_TIMEOUT_MS,
} from './constants.ts'
import { isRecord } from './json.helper.ts'
import type { ReleaseInfo, UpdateApplyResult, UpdateCheckResult } from './types.ts'

const compareVersions = (left: string, right: string): -1 | 0 | 1 => {
  const a = SEMVER_PATTERN.exec(left.trim())
  const b = SEMVER_PATTERN.exec(right.trim())
  if (!a || !b) {
    throw new Error(`Invalid semantic version: "${left}" vs "${right}".`)
  }
  for (let i = 1; i <= 3; i += 1) {
    const diff = Number(a[i]) - Number(b[i])
    if (diff < 0) return -1
    if (diff > 0) return 1
  }
  return 0
}

const parseSha256Sums = (content: string): Map<string, string> => {
  const map = new Map<string, string>()
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed) continue
    const match = /^([a-fA-F0-9]{64})\s+\*?([^\s/\\]+)$/.exec(trimmed)
    if (!match?.[1] || !match[2]) continue
    const hash = match[1].toLowerCase()
    if (SHA256_PATTERN.test(hash)) map.set(match[2], hash)
  }
  return map
}

const sha256Hex = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex')

const assertSafeDownloadUrl = (rawUrl: string, allowLoopback: boolean): string => {
  const parsed = new URL(rawUrl)
  if (parsed.protocol === 'https:') return parsed.toString()
  if (allowLoopback && parsed.protocol === 'http:' && parsed.hostname === '127.0.0.1') {
    return parsed.toString()
  }
  throw new Error(`Refusing insecure download URL: ${rawUrl}`)
}

const fetchWithTimeout = async (
  fetchFn: typeof fetch,
  url: string,
  headers: Record<string, string>,
  timeoutMs: number,
): Promise<Response> => {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetchFn(url, { headers, signal: controller.signal, redirect: 'follow' })
  } finally {
    clearTimeout(timer)
  }
}

const downloadBoundedBytes = async (
  fetchFn: typeof fetch,
  rawUrl: string,
  allowLoopback: boolean,
  timeoutMs: number,
): Promise<Uint8Array> => {
  const safeUrl = assertSafeDownloadUrl(rawUrl, allowLoopback)
  const response = await fetchWithTimeout(
    fetchFn,
    safeUrl,
    { 'User-Agent': `gather-agent/${GATHER_AGENT_VERSION}` },
    timeoutMs,
  )
  if (!response.ok) {
    throw new Error(`Download failed (${response.status}) for ${safeUrl}.`)
  }
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_UPDATE_BYTES) {
    throw new Error(`Unexpected asset size (${bytes.byteLength} bytes) for ${safeUrl}.`)
  }
  return bytes
}

const parseReleaseEntry = (raw: unknown): ReleaseInfo | null => {
  if (!isRecord(raw) || raw.draft === true || raw.prerelease === true) return null
  if (
    typeof raw.tag_name !== 'string' ||
    !raw.tag_name.startsWith(RELEASE_TAG_PREFIX) ||
    typeof raw.html_url !== 'string' ||
    !Array.isArray(raw.assets)
  ) {
    return null
  }
  const version = raw.tag_name.slice(RELEASE_TAG_PREFIX.length)
  if (!SEMVER_PATTERN.test(version)) return null
  const assets: Record<string, string> = {}
  for (const item of raw.assets) {
    if (
      isRecord(item) &&
      typeof item.name === 'string' &&
      typeof item.browser_download_url === 'string'
    ) {
      assets[item.name] = item.browser_download_url
    }
  }
  const checksumsUrl = assets['SHA256SUMS.txt']
  if (!checksumsUrl) return null
  for (const fileName of SKILL_FILES) {
    if (!assets[fileName]) return null
  }
  return {
    version,
    tag: raw.tag_name,
    releaseUrl: raw.html_url,
    assets,
    checksumsUrl,
  }
}

const fetchLatestRelease = async ({
  repo = process.env.GATHER_AGENT_REPO ?? DEFAULT_RELEASE_REPO,
  apiBaseUrl = process.env.GATHER_AGENT_API_BASE ?? DEFAULT_GITHUB_API,
  fetchFn = globalThis.fetch.bind(globalThis),
  timeoutMs = UPDATE_TIMEOUT_MS,
}: {
  repo?: string
  apiBaseUrl?: string
  fetchFn?: typeof fetch
  timeoutMs?: number
} = {}): Promise<ReleaseInfo> => {
  const cleanRepo = repo.trim()
  if (!REPO_PATTERN.test(cleanRepo)) {
    throw new Error(`Invalid GitHub repository: ${cleanRepo}`)
  }
  const cleanApi = apiBaseUrl.replace(/\/+$/, '')
  const url = `${cleanApi}/repos/${cleanRepo}/releases?per_page=20`
  const response = await fetchWithTimeout(
    fetchFn,
    url,
    {
      Accept: 'application/vnd.github+json',
      'User-Agent': `gather-agent/${GATHER_AGENT_VERSION}`,
    },
    timeoutMs,
  )
  if (!response.ok) {
    throw new Error(`GitHub Releases check failed (${response.status}).`)
  }
  const list: unknown = await response.json()
  if (!Array.isArray(list)) {
    throw new Error('Unexpected GitHub Releases response.')
  }
  const releases = list
    .map(parseReleaseEntry)
    .filter((entry): entry is ReleaseInfo => entry !== null)
    .sort((a, b) => compareVersions(b.version, a.version))
  const latest = releases[0]
  if (!latest) {
    throw new Error(`No ${RELEASE_TAG_PREFIX}* release found in ${cleanRepo}.`)
  }
  return latest
}

const checkForUpdate = async (
  options: {
    currentVersion?: string
    repo?: string
    apiBaseUrl?: string
    fetchFn?: typeof fetch
    timeoutMs?: number
  } = {},
): Promise<UpdateCheckResult> => {
  const currentVersion = options.currentVersion ?? GATHER_AGENT_VERSION
  const latest = await fetchLatestRelease(options)
  return {
    currentVersion,
    latestVersion: latest.version,
    updateAvailable: compareVersions(latest.version, currentVersion) > 0,
    releaseTag: latest.tag,
    releaseUrl: latest.releaseUrl,
  }
}

const applyUpdate = async ({
  skillDir = dirname(fileURLToPath(import.meta.url)),
  currentVersion = GATHER_AGENT_VERSION,
  force = false,
  repo,
  apiBaseUrl,
  fetchFn = globalThis.fetch.bind(globalThis),
  timeoutMs = UPDATE_TIMEOUT_MS,
}: {
  skillDir?: string
  currentVersion?: string
  force?: boolean
  repo?: string
  apiBaseUrl?: string
  fetchFn?: typeof fetch
  timeoutMs?: number
} = {}): Promise<UpdateApplyResult> => {
  const latest = await fetchLatestRelease({ repo, apiBaseUrl, fetchFn, timeoutMs })
  if (!force && compareVersions(latest.version, currentVersion) <= 0) {
    return {
      status: 'up-to-date',
      currentVersion,
      latestVersion: latest.version,
      releaseTag: latest.tag,
      releaseUrl: latest.releaseUrl,
      skillDir,
      filesUpdated: [],
    }
  }
  const allowLoopback = Boolean(apiBaseUrl && apiBaseUrl.startsWith('http://127.0.0.1'))
  const checksumBytes = await downloadBoundedBytes(
    fetchFn,
    latest.checksumsUrl,
    allowLoopback,
    timeoutMs,
  )
  const sums = parseSha256Sums(Buffer.from(checksumBytes).toString('utf8'))
  const verifiedFiles: { name: string; bytes: Uint8Array }[] = []
  for (const fileName of SKILL_FILES) {
    const assetUrl = latest.assets[fileName]
    const expectedHash = sums.get(fileName)
    if (!assetUrl || !expectedHash || !SHA256_PATTERN.test(expectedHash)) {
      throw new Error(`Missing SHA-256 checksum or asset URL for ${fileName}.`)
    }
    const bytes = await downloadBoundedBytes(fetchFn, assetUrl, allowLoopback, timeoutMs)
    if (sha256Hex(bytes) !== expectedHash) {
      throw new Error(`SHA-256 checksum mismatch for ${fileName}.`)
    }
    verifiedFiles.push({ name: fileName, bytes })
  }
  await mkdir(skillDir, { recursive: true })
  for (const file of verifiedFiles) {
    const targetPath = join(skillDir, file.name)
    const tmpPath = `${targetPath}.${process.pid}.tmp`
    await writeFile(tmpPath, file.bytes)
    try {
      await rename(tmpPath, targetPath)
    } catch (error) {
      await rm(tmpPath, { force: true }).catch(() => undefined)
      throw error
    }
  }
  return {
    status: 'updated',
    currentVersion,
    latestVersion: latest.version,
    releaseTag: latest.tag,
    releaseUrl: latest.releaseUrl,
    skillDir,
    filesUpdated: verifiedFiles.map((file) => file.name),
  }
}

export { applyUpdate, checkForUpdate, compareVersions, fetchLatestRelease, parseSha256Sums }
