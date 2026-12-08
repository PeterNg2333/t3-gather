import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)

test('Report bug opens from Settings, validates input, attaches screenshot, and prepares GitHub issue', async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 500 })
  await signInAs(page, 'alice')
  await page.evaluate(() => {
    window.open = () => null
  })

  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Report bug', exact: true }).click()

  const dialog = page.getByRole('dialog', { name: 'Report bug', exact: true })
  await expect(dialog).toBeVisible()

  await dialog.getByRole('button', { name: 'Submit on GitHub', exact: true }).click()
  await expect(dialog.getByRole('alert')).toContainText('short bug summary')

  await dialog.getByLabel('Summary', { exact: true }).fill('Test UI glitch')
  await dialog
    .getByLabel('Details', { exact: true })
    .fill('Opened settings on compact viewport and checked report flow.')

  await dialog.getByLabel('Upload screenshot', { exact: true }).setInputFiles({
    name: 'screen.png',
    mimeType: 'image/png',
    buffer: TINY_PNG,
  })
  await expect(dialog.getByAltText('Bug report screenshot preview')).toBeVisible()
  await expect(dialog).toContainText('1 × 1 PNG')

  await dialog.getByRole('button', { name: 'Submit on GitHub', exact: true }).click()
  await expect(dialog.getByRole('status')).toBeVisible()

  const openLink = dialog.getByRole('link', { name: 'Open GitHub issue', exact: true })
  await expect(openLink).toBeVisible()
  const href = await openLink.getAttribute('href')
  expect(href).toBeTruthy()
  const parsed = new URL(href!)
  expect(`${parsed.origin}${parsed.pathname}`).toBe(
    'https://github.com/PeterNg2333/t3-gather/issues/new',
  )
  expect(parsed.searchParams.get('labels')).toBe('bug')
  expect(parsed.searchParams.get('title')).toBe('Test UI glitch')
  expect(parsed.searchParams.get('body')).toContain(
    'Opened settings on compact viewport and checked report flow.',
  )
  expect(parsed.searchParams.get('body')).toContain('**Reporter:** Alice')

  await dialog.getByRole('button', { name: 'Remove screenshot', exact: true }).click()
  await expect(dialog.getByAltText('Bug report screenshot preview')).toHaveCount(0)
})

test('People panel renders compact single-row cards without status prose and collapses actions when narrow', async ({
  browser,
  baseURL,
}) => {
  const bobContext = await browser.newContext({ viewport: { width: 900, height: 500 } })
  const aliceContext = await browser.newContext({ viewport: { width: 900, height: 500 } })
  const bobPage = await bobContext.newPage()
  const alicePage = await aliceContext.newPage()

  try {
    await bobPage.goto(baseURL!)
    await signInAs(bobPage, 'bob')

    await alicePage.goto(baseURL!)
    await signInAs(alicePage, 'alice')
    await alicePage.getByRole('button', { name: 'Settings', exact: true }).click()
    await alicePage.getByRole('button', { name: 'People', exact: true }).click()

    const dialog = alicePage.getByRole('dialog', { name: 'People', exact: true })
    await expect(dialog).toBeVisible()

    const bobRow = dialog.getByRole('article', { name: 'Bob', exact: true })
    await expect(bobRow).toBeVisible()
    await expect(bobRow).not.toContainText('In the office')
    await expect(bobRow).not.toContainText('Offline')

    const desktopBox = await bobRow.boundingBox()
    expect(desktopBox).not.toBeNull()
    expect(desktopBox!.height).toBeLessThanOrEqual(52)

    await expect(bobRow.getByRole('button', { name: 'Message', exact: true })).toBeVisible()
    await expect(bobRow.getByRole('button', { name: 'Visit farm', exact: true })).toBeVisible()
    await expect(bobRow.getByRole('button', { name: 'Locate', exact: true })).toBeVisible()
    await expect(bobRow.getByRole('button', { name: 'More actions', exact: true })).toHaveCount(0)

    await alicePage.setViewportSize({ width: 320, height: 480 })
    await bobRow.scrollIntoViewIfNeeded()
    const moreButton = bobRow.getByRole('button', { name: 'More actions', exact: true })
    await expect(moreButton).toBeVisible()

    const narrowBox = await bobRow.boundingBox()
    expect(narrowBox).not.toBeNull()
    expect(narrowBox!.height).toBeLessThanOrEqual(52)

    await moreButton.click()
    const overflowMenu = bobRow.getByRole('menu', { name: 'More actions', exact: true })
    await expect(overflowMenu).toBeVisible()
    await expect(overflowMenu.getByRole('menuitem', { name: 'Locate', exact: true })).toBeVisible()

    await alicePage.keyboard.press('Escape')
    await expect(overflowMenu).toHaveCount(0)
    await expect(dialog).toBeVisible()
  } finally {
    await Promise.all([bobContext.close(), aliceContext.close()])
  }
})
