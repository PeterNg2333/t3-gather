import { mkdirSync } from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'

const COMPACT_VIEWPORT = { width: 640, height: 480 }
const DESKTOP_VIEWPORT = { width: 1280, height: 720 }

const sanitizeName = (label: string): string =>
  label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || 'view'

const captureVerificationViews = async (page: Page, label: string): Promise<string[]> => {
  const dir = process.env.VERIFY_SCREENSHOT_DIR
  if (!dir || page.isClosed()) {
    return []
  }
  mkdirSync(dir, { recursive: true })
  const slug = sanitizeName(label)
  const original = page.viewportSize() ?? DESKTOP_VIEWPORT
  const outputs: string[] = []

  const desktopPath = path.join(dir, `${slug}-desktop.png`)
  await page.setViewportSize(DESKTOP_VIEWPORT)
  await page.screenshot({ path: desktopPath, fullPage: false })
  outputs.push(desktopPath)

  const compactPath = path.join(dir, `${slug}-compact.png`)
  await page.setViewportSize(COMPACT_VIEWPORT)
  await page.screenshot({ path: compactPath, fullPage: false })
  outputs.push(compactPath)

  await page.setViewportSize(original)
  return outputs
}

export { captureVerificationViews }
