import { afterEach, describe, expect, test, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { isIncompleteInitialProfile } from '@/kernel/firebase/session.service.ts'
import { createKernel, readableOf, type AuthPort, type KernelInstance } from '@/kernel/sdk.ts'
import { attachGalleryDialog } from '@/plugins/lobby/appearance-gallery.helper.ts'
import { AppearanceGalleryCards } from '@/plugins/lobby/AppearanceGalleryCards.tsx'
import { AppearanceGalleryPresetDetails } from '@/plugins/lobby/AppearanceGalleryPresetDetails.tsx'
import { AvatarPresetPicker } from '@/plugins/lobby/AvatarPresetPicker.tsx'
import defaultSkin from '@/plugins/skins/default/plugin.ts'
import { AVATAR_PRESETS } from '@/shared/lobby/avatar-presets.catalog.ts'
import { MODULAR_TEMPLATES } from '@/shared/lobby/modular-avatar.catalog.ts'
import { encodeModularAvatar } from '@/shared/lobby/modular-avatar.helper.ts'
import { AuthGate } from '@/ui/auth/AuthGate.tsx'
import { ShellContext } from '@/ui/shell.hooks.ts'
import { createFakeSession } from '@tests/kernel/host/session.fixture.ts'

const kernels: KernelInstance[] = []

const renderGate = (needsSetup: boolean) => {
  const fake = createFakeSession('alice')
  const session = { ...fake.session, needsSetup }
  const kernel = createKernel({
    initialSkinId: 'default',
    session: readableOf(session),
  })
  kernels.push(kernel)
  kernel.host.boot([defaultSkin])
  const auth: AuthPort = {
    get: () => ({
      status: 'signed-in',
      access: 'granted',
      user: { uid: 'alice', email: 'alice@example.com', displayName: 'Alice', photoUrl: null },
      error: null,
    }),
    subscribe: () => () => {},
    signInWithGoogle: async () => {},
    signOut: async () => {},
    beforeSignOut: () => () => {},
  }
  return renderToStaticMarkup(
    createElement(
      ShellContext,
      { value: { kernel, auth, mode: 'emulator' } },
      createElement(AuthGate),
    ),
  )
}

afterEach(() => {
  kernels.splice(0).forEach((kernel) => kernel.dispose())
  vi.unstubAllGlobals()
})

describe('initial login setup flow and gallery presets', () => {
  test('identifies only untouched brand-new profiles as needing initial setup', () => {
    const base = {
      displayName: 'New Member',
      avatar: { presetId: 'default' },
      createdAt: 1000,
      updatedAt: 1000,
    }
    expect(isIncompleteInitialProfile(base)).toBe(true)
    expect(isIncompleteInitialProfile({ ...base, updatedAt: 2000 })).toBe(false)
    expect(isIncompleteInitialProfile({ ...base, avatar: { presetId: 'avatar-2' } })).toBe(false)
    expect(isIncompleteInitialProfile({ ...base, statusText: 'Hello' })).toBe(false)
    expect(
      isIncompleteInitialProfile({
        ...base,
        appearanceRef: { source: 'default' },
      }),
    ).toBe(false)
  })

  test('AuthGate renders SetupView for first-time logins with modular studio tabs and tone swatches', () => {
    const html = renderGate(true)
    expect(html).toContain('Welcome to T3 Gather')
    expect(html).toContain('Initial profile setup')
    expect(html).toContain('Enter office')
    expect(html).toContain('Skip for now')
    expect(html).toContain('Undo')
    expect(html).toContain('Reset')
    expect(html).toContain('Random')
    expect(html).toContain('role="tablist"')
    expect(html).toContain('Hair color')
    expect(html).toContain('Long Straight')
    expect(html).toContain('Space Buns')
    expect(html).not.toContain('aria-label="Office"')
  })

  test('AuthGate sends returning members straight to the office workbench', () => {
    vi.stubGlobal('window', { location: { search: '' } })
    const html = renderGate(false)
    expect(html).toContain('aria-label="Office"')
    expect(html).not.toContain('Welcome to T3 Gather')
  })

  test('Appearance Gallery renders all eight built-in character cards and preset details', () => {
    const fake = createFakeSession('alice')
    const cardsHtml = renderToStaticMarkup(
      createElement(AppearanceGalleryCards, {
        items: [],
        presets: AVATAR_PRESETS,
        themes: [defaultSkin.lobby],
        selectedId: 'preset/avatar-2',
        personalItems: [],
        onSelect: () => {},
      }),
    )
    for (const preset of AVATAR_PRESETS) {
      expect(cardsHtml).toContain(`aria-label="Preview ${preset.label}"`)
    }
    expect(cardsHtml).toContain('aria-label="Preview Forest Sweater" aria-pressed="true"')

    const detailsHtml = renderToStaticMarkup(
      createElement(AppearanceGalleryPresetDetails, {
        preset: AVATAR_PRESETS[1],
        session: fake.session,
        themes: [defaultSkin.lobby],
        busy: false,
        onApplyPreset: () => {},
      }),
    )
    expect(detailsHtml).toContain('Forest Sweater')
    expect(detailsHtml).toContain('Built-in character')
    expect(detailsHtml).toContain('Apply character')

    const modularSession = {
      ...fake.session,
      me: {
        ...fake.session.me,
        avatar: { presetId: encodeModularAvatar(MODULAR_TEMPLATES[2].config) },
      },
    }
    const grayHoodieHtml = renderToStaticMarkup(
      createElement(AppearanceGalleryPresetDetails, {
        preset: AVATAR_PRESETS[0],
        session: modularSession,
        themes: [defaultSkin.lobby],
        busy: false,
        onApplyPreset: () => {},
      }),
    )
    expect(grayHoodieHtml).not.toContain('disabled=""')

    const uncheckedPickerHtml = renderToStaticMarkup(
      createElement(AvatarPresetPicker, {
        value: '',
        themes: [defaultSkin.lobby],
        onSelect: () => {},
      }),
    )
    expect(uncheckedPickerHtml).not.toContain('aria-checked="true"')
  })

  test('attachGalleryDialog supports attach, detach, and second attach cleanly', () => {
    const focus = vi.fn()
    class FakeElement {
      isConnected = true
      focus = focus
    }
    const opener = new FakeElement()
    vi.stubGlobal('HTMLElement', FakeElement)
    vi.stubGlobal('document', { activeElement: opener })
    const dialog = {
      open: false,
      showModal: vi.fn(() => {
        dialog.open = true
      }),
      close: vi.fn(() => {
        dialog.open = false
      }),
    }
    try {
      const detachFirst = attachGalleryDialog(dialog as unknown as HTMLDialogElement)
      expect(dialog.showModal).toHaveBeenCalledTimes(1)
      expect(dialog.open).toBe(true)
      detachFirst?.()
      expect(dialog.close).toHaveBeenCalledTimes(1)
      expect(dialog.open).toBe(false)
      expect(focus).toHaveBeenCalledTimes(1)
      const detachSecond = attachGalleryDialog(dialog as unknown as HTMLDialogElement)
      expect(dialog.showModal).toHaveBeenCalledTimes(2)
      expect(dialog.open).toBe(true)
      detachSecond?.()
      expect(dialog.close).toHaveBeenCalledTimes(2)
      expect(dialog.open).toBe(false)
      expect(focus).toHaveBeenCalledTimes(2)
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
