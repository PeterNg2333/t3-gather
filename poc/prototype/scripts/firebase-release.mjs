import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join, relative } from 'node:path'
import { loadEnv } from 'vite'

const root = fileURLToPath(new URL('../', import.meta.url))
const directory = join(root, 'web', 'dist-firebase')
const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
const hash = value => createHash('sha256').update(value).digest('hex')
async function files(at = directory) {
  const output = {}
  for (const item of (await readdir(at, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
    const path = join(at, item.name)
    if (item.isDirectory()) Object.assign(output, await files(path))
    else if (item.name !== 'version.json') output[relative(directory, path).replaceAll('\\', '/')] = hash(await readFile(path))
  }
  return output
}
const command = process.argv[2]
if (command === 'stamp') {
  const env = loadEnv('firebase', join(root, 'web'), 'VITE_')
  const manifest = { gitSha: git(['rev-parse', 'HEAD']), tree: git(['rev-parse', 'HEAD^{tree}']),
    dirty: Boolean(git(['status', '--porcelain=v1', '--untracked-files=normal'])),
    builtAt: new Date().toISOString(), configurationHash: hash(JSON.stringify(Object.entries(env).sort())), files: await files() }
  await writeFile(join(directory, 'version.json'), JSON.stringify(manifest, null, 2) + '\n')
  console.log(JSON.stringify({ gitSha: manifest.gitSha, dirty: manifest.dirty, files: Object.keys(manifest.files).length }))
} else if (command === 'verify') {
  const manifest = JSON.parse(await readFile(join(directory, 'version.json'), 'utf8'))
  assert.equal(manifest.gitSha, git(['rev-parse', 'HEAD']), 'Build does not match the current commit.')
  assert.equal(manifest.tree, git(['rev-parse', 'HEAD^{tree}']), 'Build does not match the committed tree.')
  assert.equal(manifest.dirty, false, 'Build came from an uncommitted working tree. Rebuild after committing.')
  assert.equal(git(['status', '--porcelain=v1', '--untracked-files=normal']), '', 'Working tree changed after the release build.')
  assert.deepEqual(await files(), manifest.files, 'Built files changed after stamping.')
  const live = process.argv[3]
  if (live) {
    const base = new URL(live)
    assert.equal(base.protocol, 'https:', 'Live verification requires HTTPS.')
    const response = await fetch(new URL('/version.json?sha=' + manifest.gitSha, base), { cache: 'no-store', redirect: 'error' })
    assert.equal(response.status, 200)
    const deployed = await response.json()
    assert.equal(deployed.gitSha, manifest.gitSha, 'The live commit is stale.')
    assert.equal(deployed.tree, manifest.tree)
    assert.equal(deployed.dirty, false)
    assert.equal(deployed.configurationHash, manifest.configurationHash)
    assert.deepEqual(deployed.files, manifest.files)
    const queue = Object.entries(manifest.files)
    await Promise.all(Array.from({ length: 6 }, async () => {
      while (queue.length) {
        const [name, expected] = queue.shift()
        const asset = await fetch(new URL('/' + name + '?sha=' + manifest.gitSha, base), { cache: 'no-store', redirect: 'error' })
        assert.equal(asset.status, 200, name)
        assert.equal(hash(Buffer.from(await asset.arrayBuffer())), expected, 'Live file mismatch: ' + name)
      }
    }))
  }
  console.log(JSON.stringify({ status: 'pass', gitSha: manifest.gitSha, filesVerified: Object.keys(manifest.files).length, target: live ?? 'local release snapshot' }))
} else {
  throw new Error('Use stamp after building, or verify [https://hosting-url] before/after deployment.')
}
