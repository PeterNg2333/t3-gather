import type { Page } from '@playwright/test'
import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'
import { emulatorUid } from '#e2e/support/fx.ts'
import { officeFloor, walkLobbyTo } from '#e2e/support/lobby.ts'
import {
  castSkill,
  muteSkills,
  seedSkill,
  skillNetwork,
  waitForSkillReady,
} from '#e2e/support/skill.ts'

const waitForSavedSkill = async (page: Page, name: string): Promise<void> => {
  await page.bringToFront()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Arena', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Your skill' }).getByRole('heading')).toContainText(
    name,
  )
  await page.getByRole('button', { name: 'Close Arena', exact: true }).click()
}

test('skill effects and visuals use local revision caches without teammate Firestore reads', async ({
  page,
  browser,
  baseURL,
  request,
}, testInfo) => {
  test.setTimeout(150_000)
  const remoteContext = await browser.newContext({ baseURL })
  const remote = await remoteContext.newPage()
  const errors: string[] = []
  remote.on('pageerror', (error) => errors.push(error.message))
  const network = skillNetwork(remote)
  try {
    await signInAs(page, 'frank')
    await signInAs(remote, 'carol')
    const casterUid = await emulatorUid(request, 'frank@example.com')
    const remoteUid = await emulatorUid(request, 'carol@example.com')
    const skill = {
      v: 1,
      kind: 'skill',
      flavor: 'A locally cached skill.',
      skillKind: 'attack',
      element: 'fire',
      shape: 'line',
      rangeTiles: 6,
      radiusTiles: 0,
      delivery: 'projectile',
      tickMs: 300,
      stacking: 'refresh',
      damageText: 'plain',
      statusIcon: 'none',
      palette: { primary: '#ff6a2a', secondary: '#ffc23a', glow: '#fff0b0', gradient: 'radial' },
      shake: 0,
      flash: 0,
      phases: {
        windup: [],
        impact: [
          {
            piece: 'burst',
            anchor: 'target',
            depth: 'body',
            motion: 'static',
            motif: 'none',
            sprite: 'star',
            color: 'primary',
            blend: 'normal',
            scale: 1,
            count: 3,
            startMs: 0,
            durationMs: 1000,
            spin: 0,
          },
        ],
        linger: [],
      },
      name: 'Local Ember',
      damage: 8,
      hits: 1,
      castMs: 0,
      cooldownMs: 4000,
      status: { type: 'none', magnitude: 0, durationMs: 0 },
    }
    await seedSkill(request, casterUid, skill, 1)
    await waitForSavedSkill(page, skill.name)
    for (const player of [page, remote]) {
      await expect(officeFloor(player)).toHaveAttribute('data-scene-ready', 'true')
      await walkLobbyTo(player, 'x', 22)
      await walkLobbyTo(player, 'y', 27)
    }
    await walkLobbyTo(page, 'x', 20)
    await walkLobbyTo(page, 'x', 21)
    await walkLobbyTo(remote, 'x', 24)
    await expect(officeFloor(remote)).toHaveAttribute('data-arena', 'true')
    await muteSkills(remote, true)
    const effectPath = `/skillEffects/${casterUid}`
    const visualPath = `/skillVisuals/${casterUid}`
    const count = (path: string) => network.reads.filter((read) => read.path === path).length
    await castSkill(page)
    await expect(officeFloor(remote)).toHaveAttribute('data-hp', '85')
    expect(count(effectPath)).toBe(1)
    expect(count(visualPath)).toBe(0)
    await muteSkills(remote, false)
    await waitForSkillReady(page)
    await castSkill(page)
    await expect(officeFloor(remote)).toHaveAttribute('data-hp', '70')
    await expect.poll(() => count(visualPath)).toBe(1)
    expect(count(effectPath)).toBe(1)
    await remote.screenshot({ path: testInfo.outputPath('picture-skill-cache.png') })
    await remote.reload()
    await expect(officeFloor(remote)).toHaveAttribute('data-scene-ready', 'true')
    await walkLobbyTo(remote, 'x', 22)
    await walkLobbyTo(remote, 'y', 27)
    await walkLobbyTo(remote, 'x', 24)
    await waitForSkillReady(page)
    await castSkill(page)
    await expect(officeFloor(remote)).toHaveAttribute('data-hp', '85')
    expect(count(effectPath)).toBe(1)
    expect(count(visualPath)).toBe(1)
    await muteSkills(remote, true)
    await seedSkill(request, casterUid, { ...skill, name: 'New Ember' }, 2)
    await waitForSavedSkill(page, 'New Ember')
    await waitForSkillReady(page)
    await castSkill(page)
    await expect.poll(() => count(effectPath)).toBe(2)
    await expect(officeFloor(remote)).toHaveAttribute('data-hp', '70')
    expect(count(visualPath)).toBe(1)
    expect(
      network.reads.filter(
        (read) => read.path.startsWith('/skillEffects/') || read.path.startsWith('/skillVisuals/'),
      ),
    ).toEqual([
      { action: 'g', path: effectPath },
      { action: 'g', path: visualPath },
      { action: 'g', path: effectPath },
    ])
    expect(network.firestoreTargets.length).toBeGreaterThan(0)
    expect(network.firestoreTargets).not.toContain(casterUid)
    expect(new Set(network.firestoreTargets)).toEqual(new Set([remoteUid]))
    expect(errors).toEqual([])
    await testInfo.attach('skill-read-evidence', {
      body: JSON.stringify(network, null, 2),
      contentType: 'application/json',
    })
  } finally {
    await remoteContext.close()
  }
})
