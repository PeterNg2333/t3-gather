import { signInAs } from '#e2e/support/auth.ts'
import { openFarm } from '#e2e/support/farm.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

test('Traditional Chinese covers farm production scenes, collection panels and return navigation', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('qq-farm.language', 'tc'))
  await signInAs(page, 'frank')
  await openFarm(page, { readSummary: false })
  const farm = page.getByRole('region', { name: 'Farm', exact: true })
  await expect(farm.getByRole('group', { name: '農場介面', exact: true })).toHaveAttribute(
    'aria-busy',
    'false',
  )
  const summary = farm.getByRole('dialog', { name: '你離開之後', exact: true })
  if (await summary.isVisible())
    await summary.getByRole('button', { name: '開始種田', exact: true }).click()
  await farm.getByRole('button', { name: '牧場', exact: true }).click()
  const pasture = farm.getByRole('region', { name: '牧場', exact: true })
  await pasture.getByRole('button', { name: '乳牛', exact: true }).click()
  const cow = farm.getByRole('dialog', { name: '乳牛照料', exact: true })
  await expect(cow.getByRole('button', { name: '領養乳牛', exact: true })).toBeVisible()
  await cow.getByRole('button', { name: '關閉', exact: true }).click()
  await pasture.getByRole('button', { name: '加工坊', exact: true }).click()
  const workshop = farm.getByRole('region', { name: '加工坊', exact: true })
  for (const product of ['草莓果醬', '黃金花束']) {
    await workshop.getByRole('button', { name: product, exact: true }).click()
    const recipe = farm.getByRole('dialog', { name: product, exact: true })
    await expect(recipe.getByRole('button', { name: '製作' + product, exact: true })).toBeVisible()
    await recipe.getByRole('button', { name: '關閉', exact: true }).click()
  }
  await workshop.getByRole('button', { name: '返回農場', exact: true }).click()
  await farm.getByRole('button', { name: '釣魚池塘', exact: true }).click()
  const pond = farm.getByRole('dialog', { name: '釣魚池塘', exact: true })
  await expect(pond).toContainText('黃金錦鯉')
  await pond.getByRole('button', { name: '關閉', exact: true }).click()
  await farm.getByRole('button', { name: '農場裝飾', exact: true }).click()
  const decorations = farm.getByRole('dialog', { name: '農場裝飾', exact: true })
  await expect(decorations).toContainText('花園風車')
  await decorations.getByRole('button', { name: '關閉', exact: true }).click()
  await page.getByRole('button', { name: 'Exit game', exact: true }).click()
  await expect(page.getByRole('textbox', { name: 'Message', exact: true })).toBeVisible()
})
