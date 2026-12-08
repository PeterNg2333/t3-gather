# React UI and Responsive Layout Cheat Sheet

## When to Use React vs. Phaser

- **Use React (`*.tsx`)** for panels, dialogs, settings, chat composer, shops, HUD overlays, and `layout: 'panel'` mini-games.
- **Use Phaser (`engine/kit.ts`)** for the 2D office stage, sprite animations, movement, projectiles, and `layout: 'scene'` mini-game canvases.
- Connect a Phaser game scene to its optional React overlay through the typed `channel` (`EventBusContract<TChannel>`). Never import React inside `engine/`.

## Non-Negotiable Layout Rules

1. **Centered 16:9 landscape containment:**
   - The app renders inside a centered 16:9 frame with dark borders on extra space.
   - Never cause outer document scrollbars (`overflow` stays contained).
   - Map and chat row must never overlap.
2. **Preview mode (`?display=preview`):**
   - Reserves a bottom border (at least 56 px or 18% of viewport height) for floating preview windows.
   - All dialogs, popups, and HUD buttons must stay above that bottom border.
3. **Compact viewports:**
   - Verify UI against `1440x900`, `900x500`, `640x480`, and `390x320`.
   - Dialogs must scroll internally rather than clipping buttons off-screen.
4. **Input & accessibility:**
   - Open dialogs must trap or return keyboard focus cleanly and close on `Escape`.
   - Never trigger chat send during IME composition (`event.nativeEvent.isComposing`).
   - Do not capture global WASD/Arrow keys while an `<input>` or `<textarea>` has focus.

## Styling & Security Rules

- Style components with Tailwind CSS 4 utility classes and skin CSS variables scoped to `:root[data-skin="<id>"]`.
- Never use `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, or raw `javascript:` URLs.
- Render custom artwork only from sanitized raster PNG/WebP data URLs or bundled static assets.
- Use `runtime.actions.toast(message, options)` for short notifications (rate-limited by the kernel).
- Follow file naming: **PascalCase** for React components (`ShopDialog.tsx`), **kebab-case** with role suffixes (`shop.helper.ts`, `shop.service.ts`) for non-component files.
- Keep zero inline comments in TypeScript/JavaScript files (`eslint-plugin-no-comments` enforces this).
