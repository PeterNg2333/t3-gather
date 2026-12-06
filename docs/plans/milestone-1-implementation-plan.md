# Milestone 1 Implementation Plan: Minimal Kernel, Shared Layer, Phaser Game Kit, Theme Resources, and Boundary Guard

| Field | Value |
| --- | --- |
| Status | **Implemented (all Steps 1–17 complete on branch `feat/milestone-1`).** |
| Scope | `apps/client` only. No Firebase, React UI shell, lobby plugin, or chat. |
| Source of truth | [ARCHITECTURE.md](../ARCHITECTURE.md) §3–§5 and §9; [PLAN.md](../PLAN.md) Phase 1; PoC code under [`poc/prototype/`](../../poc/prototype/) |
| Baseline commit | `330c215` (clean `main`) |
| New runtime dependencies | `phaser@^4.2.1` (aliased to its Arcade-physics build, D17), `zustand@^5.1.0`, `zod@^4.6.7`, `immer@^11.2.14`, `clsx@^2.1.1`, `lucide-react@^1.88.0` |
| New dev dependencies | `tailwindcss@^4.3.5`, `@tailwindcss/vite@^4.3.5`, `vitest@^5.1.2`, `@playwright/test@^1.65.2`, `prettier@^3.10.2`, `@types/node@^22`, `eslint@^10` with `@eslint/js`, `typescript-eslint`, `eslint-plugin-react-hooks`, `eslint-plugin-react-refresh`, `globals`, `eslint-config-prettier`; `dependency-cruiser@^18.9` |
| Definition of done | `corepack pnpm check`, `build`, `lint` (ESLint + dependency-cruiser), `test` (Vitest unit tests), `test:e2e` (Playwright), and `format:check` pass, `mc-check` reports no file-structure errors, and the browser demo works |

### Revision history

| Rev | Date (JST) | Change |
| --- | --- | --- |
| 1 | 2026-12-06 | First draft: hand-written Canvas 2D engine. |
| 2 | 2026-12-06 | PixiJS rendering with Canvas 2D drawing functions for skins. |
| 3 | 2026-12-06 | **Built on what the PoC proved.** Phaser (the PoC farm already used Phaser 3.90) instead of PixiJS. Theme plugins ship **real resources**: SVG images, raster images, sprite sheets, texture atlases, and animations, all described by one data-only asset manifest. `plugins/skins/default` and a temporary second skin are pulled forward so theme switching is proven in Milestone 1. Steps renumbered 1–17. |
| 4 | 2026-12-06 | **D16:** the lobby and every mini game share one framework-neutral `mount(container, runtime)` contract; React only supplies a `<div>` and calls `mount`. Scene games are written without React; `kit.mountPhaser()` builds the `mount` function. **D17:** `phaser` is aliased to Phaser's Arcade-physics build (measured: 312 KB gzip instead of 344 KB). Measured library sizes added (§3.7). |
| 5 | 2026-12-06 | **Games can call HTML** (§3.6). New `toast()` for the lobby (`ctx.host.toast`) and games (`runtime.actions.toast`). **D18:** a scene game may add an optional React `overlay` (for complex panels such as a shop), talking to its Phaser scene through a per-game typed `channel`. Milestone 1 defines the types and the `toast` path; `ui/` renders overlays and toasts in 2b. `mountPhaser` gains a `dom` option for Phaser DOM elements. |
| 6 | 2026-12-06 | **Toolchain aligned with the libraries used across your other projects.** Added zod (`zod/mini` in `shared/`), immer, Tailwind CSS 4, clsx, lucide-react, Prettier, Vitest, and Playwright, plus the `@/` path alias. **D5:** the guard runs on Vitest and resolves `@/…` instead of rejecting it. **D6:** pure functions get Vitest unit tests; the demo gets a Playwright test. **D19:** stay a single client package; plugins are folders, not workspace packages. **D20:** which layer may use which library. Step 1 done and measured (Phaser chunk 323 KB gzip). |
| 7 | 2026-12-06 | **D5:** the hand-written guard is replaced by **dependency-cruiser** (`.dependency-cruiser.cjs`, `pnpm lint:deps`), **ESLint** (full flat config), and the **SkillFoundry `mc-check` file-structure policy** (`checkignore.json`). The negative fixture and `tests/boundaries*` are gone. Steps 2 and 3 done. |
| 8 | 2026-12-06 | **Implemented (Steps 4–17 complete).** Key implementation adjustments recorded below. |

### Implementation notes & deviations from earlier draft

- **OOP & file naming (`AGENTS.md`)**: Implemented layers as focused OOP classes (`EventBus`, `PluginHost`, `FeatureScope`, `SlotRegistry`, `ToastService`, `ThemeResolver`, `World`, `LocalMotion`, `RemoteMotion`, `AssetLoader`, `PhaserHost`, `DirectionInput`, `AvatarService`, `LobbyScene`, `LobbyEntityLayer`) using `PascalCase` only for UI components/scene modules and `kebab-case` with role suffixes (`*.dto.ts`, `*.helper.ts`, `*.service.ts`, `*.registry.ts`, `*.resolver.ts`, `*.scope.ts`, `*.host.ts`, `*.layer.ts`) elsewhere. Zero inline comments enforced via `eslint-plugin-no-comments`.
- **Test layout**: All Vitest unit tests live in `apps/client/tests/{shared,kernel,engine,plugins}/` so `apps/client/src/` remains production-only.
- **Image/sprite-sheet avatars & real PNG sprites**: Replaced ASCII pixel-art templates (`pixelAvatar.ts`) with an image/sprite-sheet `AvatarService` (`src/engine/avatar.ts`) supporting compliant PNG/WebP/JPEG/SVG imports plus tint/pattern overlays. Generated real transparent PNG sprites for both skins (`default` portal spritesheet + avatar, `dev-night` avatar) alongside crisp SVG tiles and frame-list portals.
- **Phaser 4 runtime findings fixed in engine & Vite**:
  - `AssetLoader` normalizes URL-encoded `data:image/svg+xml,...` URLs to base64 because Phaser 4's `XHRLoader` invokes `atob` on all `data:` URLs; `vite.config.ts` also opts `.svg` out of inlining so production builds emit every SVG as a hashed asset.
  - `PhaserHost` aligns `game.domContainer` (`top: 0; left: 0`) on postBoot so `this.add.dom(...)` elements align over the canvas, and uses two-argument `.then(onFulfilled, onRejected)` so errors inside `onReady` surface instead of being swallowed.
  - `PluginHost` exposes `getInitialState()` and bound arrow store methods (`getState`, `getInitialState`, `subscribe`) so React views consume it directly with Zustand's `useStore(host, selector)`.

This report proposes how to build Milestone 1 one step at a time. Each step lists its purpose, the files it changes, what goes in them, how to verify it, and a **review checkpoint** where you approve it before the next step starts. Section 11 collects the design decisions that need an explicit yes or no.

---

## Contents

1. [Summary](#1-summary)
2. [What the PoC did, and what we keep](#2-what-the-poc-did-and-what-we-keep)
3. [Architecture recap: what Milestone 1 builds](#3-architecture-recap-what-milestone-1-builds)
4. [Resource model: SVG images and sprites](#4-resource-model-svg-images-and-sprites)
5. [Design patterns used](#5-design-patterns-used)
6. [Design flow](#6-design-flow)
7. [Step-by-step implementation](#7-step-by-step-implementation)
8. [Demo and examples](#8-demo-and-examples)
9. [Complete file change list](#9-complete-file-change-list)
10. [Verification and definition of done](#10-verification-and-definition-of-done)
11. [Decisions that need your approval](#11-decisions-that-need-your-approval)
12. [Risks and mitigations](#12-risks-and-mitigations)
13. [Out of scope](#13-out-of-scope)

---

## 1. Summary

Milestone 1 builds the parts every later feature depends on:

- **`shared/`**: stateless types and helpers, including the **asset manifest** types that describe theme and game resources.
- **`kernel/`**: the event bus, the plugin host (the one store that owns UI slots, the active skin, the sidebar, the modal, and the active game), and `sdk.ts`, the only kernel file plugins may import. The SDK defines **one `mount(container, runtime)` contract** that the lobby and every mini game implement, so React never has to know how a game is drawn (D16).
- **`engine/`**: a **game kit on top of Phaser**:
  - a framework-free Phaser host, based on the PoC's `PhaserHost.tsx`, plus `mountPhaser()`, which turns Phaser scenes into a `mount` function,
  - an asset loader that turns a manifest into Phaser loads: **SVG, PNG/WebP, sprite sheets, atlases, and animations**,
  - keyboard input that stays quiet while the user types in chat,
  - pixel avatars generated from an `AvatarSpec`,
  - the grid world, movement smoothing, and the lobby scene.
- **`plugins/skins/default/`** and a temporary **`plugins/skins/dev-night/`**: data and resource files only. They prove a theme can mix SVG tiles and sprite-sheet animations, and that switching themes at runtime works.
- **Boundary checks**: dependency-cruiser rules fail `pnpm lint` when a layer imports something it must not, including where `phaser` and each library may be used; `mc-check` keeps the `src/` layout. Pure functions get small Vitest unit tests next to their source, and the demo gets a Playwright test (D6).
- **A temporary browser demo** in `main.tsx`: walk around a lobby, press `T` to switch themes, and step on a portal to open a tiny mini game built only from `engine/kit.ts`. Milestone 2b replaces it with the real lobby plugin.

The work is ordered so the boundary guard exists **before** any layer code. Every file added after Step 3 is checked by it.

**Size estimate:** about 17 new source files, about 12 small resource files (SVG and one PNG), 4 modified files, 2 deleted; around 1,700 lines of code including the test and fixtures.

---

## 2. What the PoC did, and what we keep

The archived prototype ([`poc/prototype/web/src/`](../../poc/prototype/web/src/)) contains three games and a team lobby. This is what each one did for rendering and resources:

| PoC part | Rendering | Resources | Resource format | How resources were wired |
| --- | --- | --- | --- | --- |
| **Farm** (`games/farm/`) | **Phaser 3.90** scene in a React host (`core/PhaserHost.tsx`) | 13 images, about 428 KB | Individual **WebP** files; no sprite sheets | `assets.ts` imports each file through Vite and maps key → URL; `FarmScene.preload()` calls `this.load.image(key, url)` |
| **Starship** (`games/starship/`) | **React DOM + CSS animations** (no canvas) | 159 images, about **16 MB** | Individual **WebP** files per pose (`idle`, `idle-alt`, `attack`, `hit`) | `import.meta.glob('./assets/*.webp', { query: '?url' })`; `content/art.json` describes each creature's poses, facing, height scale, and idle timing |
| **Gomoku** (`games/gomoku/`) | **Plain React DOM** | None | — | — |
| **Gather lobby** (`gather/Gather.tsx`) | React list (team directory) | None; avatars are the name's first letter | — | — |

The farm art was generated by an AI pipeline (`scripts/farm-generate-art.mjs`, `farm-prepare-art.mjs`, `farm-check-art.mjs`) that removed a magenta matte and sliced a generated sheet into separate frames ([ART-MANIFEST.md](../../poc/prototype/web/src/games/farm/ART-MANIFEST.md)).

### What the PoC tells us

| Finding | What we do in Milestone 1 |
| --- | --- |
| Phaser worked for an image-heavy scene game (farm) with containers, tweens, depth sorting, polygon hit areas, and keyboard control. | **Use Phaser** as the engine. Port `PhaserHost.tsx`'s lifecycle (resize observer, accessible canvas label, error capture, destroy on close) into `engine/host.ts`, without React. |
| Resources were wired by hand in each game (`assets.ts`, `import.meta.glob`, `art.json`). | **One asset manifest format** for skins and games, so resources are declared as data and loaded the same way everywhere. |
| Starship described animations as a list of separate pose images in JSON. | The manifest supports **animations built from separate images** as well as from sprite-sheet frames. |
| No SVG, sprite sheet, or atlas was used anywhere. | **New in Milestone 1**: SVG images, sprite sheets, and atlases are first-class (you asked for both SVG and sprites). |
| Two of three games (Starship, Gomoku) did not need a canvas engine at all. | Phaser stays **optional per game**. `layout: 'panel'` games can be plain React; the kit is there when a game wants it. |
| Starship's 16 MB of images is large. | Images are loaded **only when their scene loads**, never bundled into JavaScript. Each game's resources live in its own folder. |
| The PoC lobby had no 2D map. | The 2D lobby scene is new work (Steps 8, 9, 13). |
| The AI art pipeline was useful but game-specific. | Out of scope now; noted as a future `tools/art/` for theme resources (§13). |

---

## 3. Architecture recap: what Milestone 1 builds

### 3.1 Layers and allowed imports

```mermaid
flowchart TD
    main["main.tsx<br/>(composition root)"]
    ui["ui/<br/>(React UI, Milestone 2b)"]
    lobby["plugins/lobby<br/>(Milestone 2b)"]
    games["plugins/games/*<br/>(Milestone 4)"]
    skins["plugins/skins/*<br/>(data + resource files)"]
    otherp["other plugins<br/>(chat, …)"]
    kit["engine/kit.ts<br/>(public game kit)"]
    engine["engine/*<br/>(internals)"]
    phaser[("phaser")]
    sdk["kernel/sdk.ts<br/>(public contract)"]
    kernel["kernel/<br/>(eventBus, pluginHost)"]
    shared["shared/<br/>(types, helpers)"]

    main --> ui & lobby & games & skins & otherp & engine & kernel
    ui --> sdk
    lobby --> sdk & engine
    games --> sdk & kit & phaser
    skins --> sdk
    otherp --> sdk
    otherp -. "avatars only" .-> kit
    kit --> engine
    engine --> phaser
    sdk --> kernel
    kernel --> shared
    engine --> shared
```

Arrows are allowed imports (every layer may also import `shared/`; those arrows are omitted). Anything not drawn is forbidden, and the boundary guard (Step 3) rejects it. **Skins never import Phaser**: they describe resources as data, and the engine loads them.

| Layer | Built in Milestone 1? | Contents after Milestone 1 |
| --- | --- | --- |
| **`shared/`** | Yes | `types.ts`, `assets.ts` (manifest types and validation), `helpers.ts` |
| **`kernel/`** | Yes | `eventBus.ts`, `pluginHost.ts`, `sdk.ts` |
| **`engine/`** | Yes | `world.ts`, `interpolation.ts`, `assetLoader.ts`, `host.ts`, `input.ts`, `pixelAvatar.ts`, `scenes/LobbyScene.ts`, `kit.ts` |
| **`plugins/skins/`** | Yes (pulled forward) | `default/`, `dev-night/` (temporary) |
| `ui/` | No (2b) | Empty; rules already enforced |
| other `plugins/` | No (2b+) | Empty; rules already enforced |
| `kernel/firebase/` | No (2a) | Empty; rules already enforced |

### 3.2 What is generic and what is lobby-only inside `engine/`

| File | Used by | Uses Phaser? |
| --- | --- | --- |
| `world.ts` | Lobby | No (pure logic) |
| `interpolation.ts` | Lobby (any grid game could reuse it) | No (pure logic) |
| `assetLoader.ts` | Lobby, mini games | Yes |
| `host.ts` | Lobby, mini games | Yes |
| `input.ts` | Lobby, mini games | Yes (wraps Phaser keyboard) |
| `pixelAvatar.ts` | Lobby, mini games, avatar editor | Only for the final texture step |
| `scenes/LobbyScene.ts` | Lobby only | Yes |
| `kit.ts` | **Public entry** for mini games and other plugins | Re-exports the generic parts |

`world.ts` and `interpolation.ts` stay free of Phaser, so movement and netcode rules do not depend on the engine.

### 3.3 Why build the guard first

The architecture only works if the layers stay separate. A single `import { db } from '../../kernel/firebase/firestore'` inside a plugin, or `import Phaser from 'phaser'` inside a skin, would quietly undo the design. Setting up the boundary checks first means the rules are checked on every `pnpm lint` from the first line of layer code.

### 3.4 Two layers, one mount contract (D16)

The lobby and the mini games are the same kind of thing: a 2D game surface. The lobby stays open in the background; a mini game opens on demand. React does not draw either of them. It draws the web interface on top.

```text
┌──────────────────────────────────────────────────────────────┐
│ Top layer: React (ui/ + plugin React components)             │  chat, teammate list, settings,
│                                                              │  game window frame, HUD overlays
├──────────────────────────────────────────────────────────────┤
│ Bottom layer: game surfaces (one Phaser instance each)       │
│   • Lobby: always mounted; paused while a game is open        │  map, walking teammates, portals
│   • Mini game: mounted on demand; destroyed on close          │  farm, gomoku, star catch
└──────────────────────────────────────────────────────────────┘
```

Both surfaces implement the **same contract** from `kernel/sdk.ts`:

```ts
export type Dispose = () => void
/** Draw into `container` however you like; return a function that removes everything. */
export type MountFn<R> = (container: HTMLElement, runtime: R) => Dispose
```

| Surface | Who implements `mount` | What `runtime` contains | Who calls `mount` |
| --- | --- | --- | --- |
| Lobby (2b) | `plugins/lobby`, using `kit.mountPhaser()` | Nothing extra: the lobby already has its `KernelContext` from `setup()` | `ui/` renders the lobby's `stage` slot entry as a `<div>` and calls `mount` |
| Scene mini game (`layout: 'scene'`) | The game's own module, using `kit.mountPhaser()` | `GameRuntimeContext` (me, teammates, location, `now()`, `openRoom()`, events, actions) | `ui/` when `activeGame` is set |
| Panel mini game (`layout: 'panel'`) | Not needed: the game is a React component (`View`), like the PoC Gomoku and Starship | Same `GameRuntimeContext`, passed as props | `ui/` renders `View` inside the React tree |
| Milestone 1 demo | `main.tsx`, using `kit.mountPhaser()` | Demo values | `main.tsx` directly (no `ui/` yet) |

What this gives you:

- **Mini game authors who use Phaser never write React.** A scene game is a Phaser scene plus three lines that call `mountPhaser`.
- **No bridge library between React and the engine.** React's only job is to provide a `<div>`, call `mount`, and call the returned `Dispose` on unmount.
- **One place owns the Phaser lifecycle** (`engine/host.ts`), so StrictMode double mounts, pausing, and cleanup are handled once, not per game.
- **The engine stays replaceable per game.** A future game could implement `mount` with another library, and nothing else would change.
- **Data that changes while a game runs** (teammates going online, for example) is passed as a small `Readable<T>` (`get()` + `subscribe()`), not as React props, because a scene game does not re-render.

### 3.6 Calling HTML from the lobby or a game (`toast`, D18)

A game surface is not limited to the canvas. There are three ways to show HTML, and none of them makes a scene game depend on React:

| # | Need | How | Who draws the HTML | Available |
| --- | --- | --- | --- | --- |
| 1 | **App interface**: chat, teammate card, invite dialog, notification | Ask the kernel: `runtime.actions.chat(uid)`, `.invite(uid)`, `.toast(message)`, or `runtime.events.emit(…)`. The lobby, being a feature plugin, can also call `ctx.host.openModal({ Component })` and `ctx.host.toast(…)` | `ui/` and the plugins that own those features (React) | Contract in Milestone 1; rendered by `ui/` in 2b |
| 2 | **The game's own HTML**: a text input, a form, help text, a speech bubble | Inside the `<div>` that `mount` receives: Phaser DOM elements (`this.add.dom(x, y, element)`, which follow the camera; confirmed present in Phaser 4.2.1's Arcade build) or plain DOM on top of the canvas | The game itself | Milestone 1 (`mountPhaser({ dom: true })`) |
| 3 | **A complex panel written in React**: shop, inventory, settings | Optional `overlay` on a scene game (D18). `ui/` renders it on top of the canvas; it talks to the scene through a per-game typed `channel` | The game's React overlay | Types in Milestone 1; rendered by `ui/` in 2b; first real use in Milestone 4 (QQ Farm) |

Why route app interface through the kernel (way 1): chat, invitations, and notifications exist once in the app, not once per game, and a game cannot accidentally depend on how they are drawn.

Why HTML inputs (way 2) instead of canvas text: Chinese and Japanese input methods, copy and paste, browser autofill, and screen readers work normally in HTML and poorly inside a canvas.

**How the overlay and the scene talk (D18).** The overlay and the scene never import each other. `ui/` creates one channel per mounted game and passes it to both: to the scene as `runtime.channel`, and to the overlay as a prop. The channel is the kernel's `createEventBus`, typed per game, and it is cleared when the game is disposed.

```mermaid
sequenceDiagram
    participant S as FarmScene (Phaser)
    participant C as channel (per game)
    participant O as Shop overlay (React)
    participant K as kernel (toast)

    S->>C: emit('shop:open', { coins: 30 })
    C-->>O: show shop panel
    O->>C: emit('shop:buy', { seed: 'carrot' })
    C-->>S: plant carrot, deduct coins
    S->>K: runtime.actions.toast('Carrot planted', { tone: 'success' })
    K-->>O: (ui/ shows the toast above everything)
```

### 3.7 Library size (measured, D17)

Measured from the official minified files in each npm package (downloaded 2026-12-06):

| Library | File | Minified | gzip | Brotli |
| --- | --- | --- | --- | --- |
| Phaser 4.2.1, full | `phaser.esm.min.js` | 1,345 KB | 344 KB | 276 KB |
| **Phaser 4.2.1, Arcade-physics build (chosen, D17)** | `phaser-arcade-physics.min.js` | 1,236 KB | **312 KB** | **250 KB** |
| Phaser 3.90 (PoC version) | `phaser.esm.min.js` | 1,169 KB | 308 KB | 247 KB |
| Excalibur 1.0.1 | `excalibur.min.js` | 770 KB | 178 KB | — |
| PixiJS 8.23, full | `pixi.min.mjs` | 891 KB | 249 KB | 198 KB |

For comparison, the current scaffold bundle (React plus Firebase initialisation) is 208 KB gzip, the PoC farm's images are 428 KB, and the PoC starship's images are 16 MB. **Resources, not the engine, dominate download size.** Phaser is loaded in its own chunk only after sign-in, cached long-term (hashed file name), and shared by the lobby and every game. Phaser ships as one prebuilt file, so Vite cannot tree-shake it; the Arcade-physics build (no Matter.js physics, which none of our games need) is the cheapest reduction. These numbers are the libraries alone; Step 1 and §10 confirm the real chunk size after `pnpm build`.

---

## 4. Resource model: SVG images and sprites

This is the core of revision 3: one **data-only** way to describe resources, used by theme plugins and game plugins alike.

### 4.1 Supported resource kinds

| Kind | Files | Best for | How the engine loads it (Phaser) |
| --- | --- | --- | --- |
| `svg` | `.svg` | Clean vector tiles, icons, UI art that must look sharp at any size | `load.svg(key, url, { width, height })`. The engine multiplies the size by the device pixel ratio so it stays sharp on high-DPI screens. |
| `image` | `.png`, `.webp`, `.jpg` | Painted or AI-generated art (like the PoC farm and starship) | `load.image(key, url)` |
| `spritesheet` | `.png`/`.webp` with equal-size frames | Walk cycles, portal animation, pixel art | `load.spritesheet(key, url, { frameWidth, frameHeight, endFrame })` |
| `atlas` | image + JSON (TexturePacker "hash" or "array") | Many differently sized frames packed together | `load.atlas(key, imageUrl, dataUrl)` |
| animation | references to the above | Any animation | `anims.create()` after loading; frames may come from **one sprite sheet** or **several separate images** (the starship pattern) |

Each entry can also say how it should be filtered when scaled: `filter: 'pixel'` (sharp, nearest-neighbour, for pixel art) or `filter: 'smooth'` (default, for SVG and painted art). This lets a pixel-art sprite sheet and a smooth SVG sit in the same scene.

### 4.2 Manifest shape (in `shared/assets.ts`)

```ts
export type AssetFilter = 'smooth' | 'pixel'

export type AssetSource =
  | { kind: 'svg'; url: string; width: number; height: number; filter?: AssetFilter }
  | { kind: 'image'; url: string; filter?: AssetFilter }
  | { kind: 'spritesheet'; url: string; frameWidth: number; frameHeight: number; frameCount?: number; filter?: AssetFilter }
  | { kind: 'atlas'; url: string; dataUrl: string; filter?: AssetFilter }

/** A frame is an asset key, optionally with a sprite-sheet index or atlas frame name. */
export type FrameRef = { asset: string; frame?: number | string }

export interface AnimationSpec {
  frames: FrameRef[] | { asset: string; start: number; end: number } // separate images, or a range of a sheet
  frameRate: number
  repeat?: number            // -1 = loop (default)
  yoyo?: boolean
}

export interface AssetManifest {
  assets: Record<string, AssetSource>
  animations?: Record<string, AnimationSpec>
}

/** What a scene asks for: a still frame or a named animation. */
export type AssetRef = FrameRef | { animation: string }

export function validateManifest(manifest: AssetManifest): string[] // human-readable problems, [] if valid
```

`validateManifest` checks that keys use `^[a-z0-9][a-z0-9.-]{0,63}$`, every animation refers to assets that exist, sheet ranges are inside `frameCount`, sizes are positive, and URLs are not empty. It is pure, so it lives in `shared/` and runs before anything reaches Phaser.

### 4.3 Theme contract (what a skin must provide for the lobby)

```ts
export interface LobbyTheme {
  manifest: AssetManifest
  tileSize: number                 // logical px per tile in the art (e.g. 32)
  floor: AssetRef | AssetRef[]     // several = random variation per tile, stable per position
  wall: AssetRef | AssetRef[]
  portal: AssetRef                 // usually an animation
  background?: HexColor            // area outside the map
  nameTag?: { color: HexColor; background: HexColor }
}
```

- **The map layout (walls, portals, walkability) belongs to the lobby**, not the theme. A theme only changes how tiles look, so switching themes can never open a wall or move a portal. This matches ARCHITECTURE.md §5.
- If a theme is missing something or fails validation, the engine uses the **default skin's** value for that item and logs which key was missing. A broken theme never leaves a blank lobby.
- Avatars stay generated from `AvatarSpec` in Milestone 1. Theme-supplied avatar parts are a later extension of this contract (§13).

### 4.4 Where resource files live and how they get URLs

```text
plugins/skins/default/
├── plugin.ts            # defineSkin({ id, name, tokens, lobby: LobbyTheme })
└── assets/
    ├── floor.svg
    ├── floor-alt.svg
    ├── wall.svg
    └── portal-sheet.png # 4 frames, 32×32 each
```

`plugin.ts` imports each file through Vite, which gives a hashed, long-cacheable URL:

```ts
import floorUrl from './assets/floor.svg?url'
```

The same URLs work for Phaser scenes and for plain React (`<img src={floorUrl}>`), so a DOM game like Starship can use the same manifest without Phaser.

---

## 5. Design patterns used

| Pattern | Where | Why it is used here |
| --- | --- | --- |
| **Microkernel (plugin architecture)** | `kernel/` + `plugins/` | The kernel stays small and fixed. Lobby, chat, games, and skins are plugins, so adding one needs zero kernel edits. |
| **Composition root** | `main.tsx` | The only file that knows about every layer. It creates the kernel, finds plugins, and mounts the UI. |
| **Facade** | `kernel/sdk.ts`, `engine/kit.ts` | Each gives plugins one import path, so internals can be reorganized without breaking plugins. |
| **Adapter** | `engine/assetLoader.ts`, `engine/host.ts` | Turn our data-only manifest and lifecycle rules into Phaser calls. Skins and the kernel never see Phaser. |
| **Data-driven configuration** | Asset manifests, `LobbyTheme`, map strings | Resources and maps are data, validated in `shared/`. Taken from the PoC starship's `art.json`. |
| **Publish/subscribe (Observer)** | `kernel/eventBus.ts`, host store subscriptions | Plugins talk without importing each other; the lobby scene reacts to skin changes from the store. |
| **Single-owner store** | `kernel/pluginHost.ts` (`zustand/vanilla`) | Slots, skin, sidebar, modal, and active game live in exactly one place. |
| **Scoped context + disposer** | `KernelContext` per plugin; `PhaserHandle.destroy()` | Everything a plugin registers is tagged with its ID and removed on teardown. Every Phaser game, keyboard binding, and theme texture has an explicit cleanup. |
| **Registry** | Plugin manifests in `pluginHost` | Plugins are plain objects found by `import.meta.glob`, validated, and stored by kind. |
| **Strategy** | `LobbyTheme` | Each skin supplies a different set of resources; the lobby scene uses whichever is active. |
| **Fallback (Null Object)** | Theme resolution | Missing or invalid theme items fall back to the default skin, so rendering always has something valid. |
| **Dependency inversion** | `engine/` depends on manifest and theme types in `shared/` | The engine never imports a skin or the kernel; skins implement an interface that lives below both. |
| **Game loop** | Phaser scene `update(time, delta)` | Phaser owns the loop; our code receives elapsed milliseconds (capped) so speed does not depend on frame rate. |
| **Flyweight / cache** | Phaser texture manager; avatar sheets | Each resource and avatar look becomes one texture shared by every sprite that uses it. |

---

## 6. Design flow

### 6.1 Boot sequence

```mermaid
sequenceDiagram
    participant M as main.tsx
    participant LS as localStorage
    participant K as createKernel()
    participant H as pluginHost
    participant R as React root
    participant E as engine (lazy chunk with phaser)

    M->>LS: read cached skinId (try/catch)
    M->>K: createKernel({ initialSkinId })
    K->>H: create zustand/vanilla store
    M->>M: import.meta.glob('./plugins/**/plugin.ts')
    M->>H: boot(manifests)
    H->>H: validate IDs and skin manifests, register skins and games
    M->>R: render (Milestone 1: demo status panel)
    M->>E: dynamic import() of engine + phaser
    E->>E: createPhaserHost(container, LobbyScene)
    Note over M,E: Milestone 1 finds 2 skins (default, dev-night).<br/>In 2b the lobby plugin loads the engine only after<br/>sign-in, so the sign-in screen stays light.
```

### 6.2 Theme switching flow

```mermaid
sequenceDiagram
    participant U as User (presses T)
    participant M as main.tsx demo
    participant H as pluginHost
    participant S as LobbyScene
    participant L as assetLoader
    participant P as Phaser

    U->>M: keydown T
    M->>H: setSkin('dev-night')
    H-->>M: store change (skinId)
    M->>S: setTheme(skins['dev-night'].lobby)
    S->>L: resolveTheme(theme, defaultTheme)
    L-->>S: resolved theme + list of fallbacks used
    S->>L: loadManifest(scene, manifest, namespace 'theme:dev-night')
    L->>P: load.svg / load.spritesheet / load.atlas …
    P-->>L: complete
    L->>P: anims.create(…)
    S->>S: swap tile and portal textures in place
    S->>L: unloadNamespace('theme:default')
    M->>LS: save skinId
```

The map, avatars, and positions do not change during a switch; only textures do.

### 6.3 Frame flow (lobby, every frame)

```mermaid
flowchart LR
    keys["input.ts<br/>direction (focus-guarded)"] --> local["createLocalMotion<br/>(interpolation.ts)"]
    local -->|"next tile?"| world["world.step()<br/>(world.ts)"]
    world -->|"new tile or blocked"| local
    local -->|"onStep(tile)"| portal{"portalAt(tile)?"}
    portal -->|yes| bus["events.emit('portal:enter')"]
    net["Network samples<br/>(demo: fake 5 Hz)"] -->|"push(sample)"| remote["createRemoteMotion<br/>(interpolation.ts)"]
    loop["Phaser update(time, delta)"] --> scene["LobbyScene.update"]
    scene -->|"update(delta)"| local & remote
    scene -->|"sprite x/y, frame, depth"| phaser[("Phaser draws")]
    camera["camera follows self,<br/>bounded to map"] --> phaser
```

The engine never reads the network. The caller (the demo now, the lobby plugin in 2b) feeds position samples in, which keeps netcode in the lobby plugin where Firebase access goes through the SDK.

### 6.4 Mini game flow

```mermaid
sequenceDiagram
    participant L as Lobby
    participant H as pluginHost
    participant UI as ui/ (game frame)
    participant G as game module (lazy chunk)
    participant K as kit.mountPhaser()

    L->>H: launchGame('qq-farm', 'farm-peter')
    H-->>L: emits game:launch
    L->>L: pause lobby Phaser game, stop /pos subscription (2b)
    H-->>UI: activeGame changed
    UI->>G: plugin.load() (downloads the game chunk)
    G-->>UI: { mount }
    UI->>G: mount(div, runtime)
    G->>K: (mount was built by mountPhaser)
    K->>K: createPhaserHost(div, scenes(runtime))
    K->>K: FarmScene.preload() → queueManifest(farmManifest)
    Note over G,K: User plays (no React inside the game)
    G->>H: runtime.actions.exit() → exitGame()
    UI->>K: Dispose() (textures, input, WebGL context freed)
    L->>L: resume lobby game, snap to latest /pos
```

A `layout: 'panel'` game skips `load()`/`mount` and is rendered as a React `View`, as in the PoC.

Each surface (the lobby, each game) gets **its own Phaser game instance**, as in the PoC. Texture keys therefore never collide between games, and closing a game frees everything it loaded (decision D11).

### 6.5 Coordinate model

- **Logical position**: integer tile `{ x, y }`. Collision and portals use only this.
- **Rendered position**: float tile units `{ px, py }`, produced by `interpolation.ts`.
- **World pixels**: `px * tileSize`; the Phaser camera turns them into screen pixels.
- **Network sample** (2a/2b): `{ x, y, f, m, t }`, the same compact keys as RTDB `/pos/{uid}` in ARCHITECTURE.md §6.

---

## 7. Step-by-step implementation

Steps are grouped into four phases. You can approve step by step or phase by phase. Nothing is committed until you approve.

| Phase | Steps | Result you can see |
| --- | --- | --- |
| A. Foundation | 1–3 | Clean scaffold; boundary guard passes on real code and catches every violation in its fixture |
| B. Shared + kernel | 4–7 | Typed contracts (including the asset manifest), event bus, plugin host, SDK; typecheck passes |
| C. Engine and game kit | 8–14 | World, motion, asset loader (SVG + sprites), Phaser host, input, avatars, lobby scene, kit |
| D. Themes, demo, wrap-up | 15–17 | Two theme skins with real resources; browser demo; docs updated; definition of done met |

---

### Phase A: Foundation

#### Step 1: Tooling baseline ✅ implemented (revision 6)

**Purpose.** Add the runtime libraries, styling, formatting, and test tools; make type-only imports explicit; add the `@/` alias.

**Files changed**

| File | Action | Change |
| --- | --- | --- |
| `apps/client/package.json` | Modify | Runtime: `phaser`, `zustand`, `zod`, `immer`, `clsx`, `lucide-react`. Dev: `tailwindcss`, `@tailwindcss/vite`, `vitest`, `@playwright/test`, `prettier`, `@types/node`. Scripts: `check` (two tsconfigs), `build` (`pnpm check && vite build`), `test` (`vitest run`), `test:watch`, `test:e2e` (`playwright test`), `format`, `format:check`. |
| `package.json` (root) | Modify | Add `test`, `test:e2e`, `format`, `format:check`, each forwarding to the client. |
| `apps/client/tsconfig.json` | Modify | Add `"verbatimModuleSyntax": true` and `"paths": { "@/*": ["./src/*"] }`. |
| `apps/client/tsconfig.node.json` | Add | Typechecks `vite.config.ts`, `playwright.config.ts`, `tests/`, and `e2e/` with Node types, so Node types never leak into `src/`. |
| `apps/client/vite.config.ts` | Modify | Tailwind plugin; `resolve.tsconfigPaths: true` (Vite 8 reads `paths` itself, so no `vite-tsconfig-paths` or `tsc-alias`); Phaser alias (D17); Vitest `test` block (`src/**/*.test.ts`, `tests/**/*.test.ts`, Node environment). |
| `apps/client/playwright.config.ts` | Add | Chromium only; starts `vite` on port 5174 for the run; reuses a running server locally. |
| `apps/client/e2e/smoke.spec.ts` | Add | Page loads, `#root` is not empty, no page errors. |
| `apps/client/.prettierrc.json`, `.prettierignore` | Add | No semicolons, single quotes, trailing commas, width 100, `endOfLine: auto` (the checkout uses CRLF through `core.autocrlf`). |
| `apps/client/src/index.css` | Modify | `@import 'tailwindcss';` first; formatted by Prettier. |
| `.gitignore` | Modify | `test-results/`, `playwright-report/`. |
| `pnpm-lock.yaml` | Modify | Generated. |

**Library roles** (enforced per layer by the guard, D20)

| Library | Used for | Where |
| --- | --- | --- |
| `zod` | Validating anything that crosses a trust boundary: skin and game manifests, plugin IDs, later Firestore documents | `zod/mini` in `shared/` and `kernel/` (smaller, tree-shakes); full `zod` in `ui/` and plugins |
| `zustand` | The kernel store (`zustand/vanilla`) and React bindings | `kernel/` vanilla only; `ui/` and plugins may use hooks |
| `immer` | Readable nested updates in stores (`zustand/middleware/immer`) | `kernel/`, `ui/`, plugins |
| `tailwindcss`, `clsx`, `lucide-react` | React UI styling, class composition, icons | `ui/`, React parts of plugins (overlays, panels). Never `shared/`, `kernel/`, `engine/`, or skins |
| `phaser` | Canvas surfaces | `engine/`, `plugins/lobby`, `plugins/games/*` |
| `vitest`, `@playwright/test` | Tests | `*.test.ts` files and `e2e/` only |

**Why `verbatimModuleSyntax`.** It forces `import type { … }` for type-only imports, which TypeScript removes from the build. The guard relies on this to tell "uses React's types" (allowed in `kernel/` and `shared/`, decision D1) from "loads React at runtime" (forbidden there).

**Phaser Arcade-physics alias (D17).** Phaser 4.2.1 publishes `dist/phaser-arcade-physics.js` next to the default `dist/phaser.esm.js`. It is the same engine without Matter.js physics, which none of our games need, and it is about 32 KB gzip smaller (§3.7). The package's `exports` field only exposes `.` and `./package.json`, so the alias resolves the package folder through `phaser/package.json` and points at the file directly:

```ts
// apps/client/vite.config.ts (sketch)
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
const phaserDir = dirname(createRequire(import.meta.url).resolve('phaser/package.json'))

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { phaser: join(phaserDir, 'dist/phaser-arcade-physics.js') } },
})
```

Code keeps writing `import Phaser from 'phaser'`, and TypeScript keeps using Phaser's own type definitions; only the bundled file changes. The Arcade build is a UMD file rather than ESM; Vite converts it. The unminified file is used so Vite's own minifier and source maps apply.

**Verify (results).**

- `corepack pnpm check` passes with both tsconfigs.
- **Phaser spike** (throwaway, removed): a scene loading one SVG, one 4-frame sprite sheet, an animation, and a tween, opened in headless Chrome, reported `{"version":"4.2.1","svg":true,"sheetFrames":5,"anim":true,"tweens":1,"renderer":2,"matter":false}`: Phaser 4 boots under Vite 8 on WebGL, and the Arcade build has everything we rely on and no Matter.js. `pnpm build` put Phaser in its own chunk `phaser-arcade-physics-*.js`: **1,256 KB, 323 KB gzip** (Vite's minifier; the 312 KB in §3.7 is Phaser's own `.min.js`).
- **Probe** (throwaway, removed): a Vitest test imported `@/probe/value.ts`, parsed with `zod/mini`, and updated with `immer`; a build rendered a Tailwind class. All passed.
- `corepack pnpm test:e2e`: the smoke test passes (Playwright 1.65.2 uses the Chromium already installed on this machine).
- `prettier --check .` flags only `App.tsx` and `firebase.ts`, which Step 2 deletes.
- If the Phaser alias causes any problem, remove it and use the default build (+32 KB gzip). Nothing else depends on it.

> **Checkpoint 1:** ✅ dependencies and scripts approved (revision 6).

---

#### Step 2: Reset the scaffold entry

**Purpose.** ARCHITECTURE.md §4 rule 0 allows only `main.tsx` and `index.css` at `src/`. The scaffold `App.tsx` and `firebase.ts` would break that rule, and Firebase setup moves to `kernel/firebase/` in 2a.

**Files changed**

| File | Action | Change |
| --- | --- | --- |
| `apps/client/src/App.tsx` | Delete | Replaced by the composition root. |
| `apps/client/src/firebase.ts` | Delete | Moves to `kernel/firebase/auth.ts` in 2a. `.env.example` and the `firebase` dependency stay. |
| `apps/client/src/main.tsx` | Modify | Temporary minimal root that renders "T3 Gather: kernel booting". Step 16 replaces it with the demo. |
| `apps/client/src/index.css` | Modify | Remove `.app` and the `body` margin (Tailwind's base styles reset it); keep `@import 'tailwindcss';` and the root font settings. Layout for the demo uses Tailwind classes in `main.tsx`. |
| `apps/client/src/vite-env.d.ts` | **Not added** | `tsconfig.json` already has `"types": ["vite/client"]`, which types `?url` imports. |

**Side effect.** The "Firebase configured" message disappears until 2a. Nothing else used it.

**Verify.** `corepack pnpm check`, `build`, `test:e2e` (smoke test), and `format:check` pass.

> **Checkpoint 2:** ✅ scaffold removal approved.

---

#### Step 3: Boundary checks with dependency-cruiser, ESLint, and the mc file-structure policy ✅ implemented (revision 7)

**Purpose.** Turn the import rules into checks that run in seconds, before any layer code exists. Revision 6 planned a hand-written guard; revision 7 replaces it with existing tools, so the rules are declarative configuration instead of 500 lines of custom code.

**Files changed**

| File | Action | Change |
| --- | --- | --- |
| `apps/client/.dependency-cruiser.cjs` | Add | The rule table below as about 25 declarative rules (`from` path → forbidden `to` path), plus `doNotFollow: node_modules`, `tsPreCompilationDeps: true` (type-only imports are seen and can be allowed), and the tsconfig, so `@/…` resolves exactly as in the build. |
| `apps/client/eslint.config.js` | Add | ESLint 10 flat config: `@eslint/js` and `typescript-eslint` recommended, `react-hooks`, `react-refresh` (Vite), `@typescript-eslint/consistent-type-imports` (matches `verbatimModuleSyntax`), and `eslint-config-prettier` last. |
| `checkignore.json` (repo root) | Add | SkillFoundry policy for `mc-check`: ignores `poc/`, and a `fileStructure` that allows only `main.tsx`, `index.css`, and the five layer folders in `src/`, with no files directly in `plugins/`. New plugin and subfolders are declared there when they are added. |
| `apps/client/package.json` | Modify | Dev: `eslint`, `@eslint/js`, `typescript-eslint`, `eslint-plugin-react-hooks`, `eslint-plugin-react-refresh`, `globals`, `eslint-config-prettier`, `dependency-cruiser`. Scripts: `lint:deps` (`depcruise src --config .dependency-cruiser.cjs`) and `lint` (`eslint . && pnpm lint:deps`). |
| `package.json` (root) | Modify | `lint` forwards to the client. |

**Who checks what**

| Concern | Tool | Command |
| --- | --- | --- |
| Layer imports, public entry points (`kernel/sdk.ts`, `engine/kit.ts`), sibling plugins, libraries per layer, React type-only in `shared/` and `kernel/`, unresolvable or undeclared packages, cycles (warning) | dependency-cruiser | `pnpm lint:deps` |
| Code quality, hooks rules, `import type` | ESLint | `pnpm lint` (runs both) |
| No comments, except tool directives (`eslint-*`, `@bypass`) | ESLint `eslint-plugin-no-comments` (`disallowComments`) | `pnpm lint` |
| Which files and folders may exist in `src/` | SkillFoundry `mc-check` (`file-structure`) | `$mc-check file structure` |

**Why not the mc `dependency-boundaries` check.** It runs dependency-cruiser too, but the checker generates its own configuration with only `name`/`from`/`to`/`circular`/`severity` (no `pathNot`, no type-only exceptions) and without `doNotFollow`, so it follows imports into Phaser and Firebase sources; a run on this project did not finish within 100 seconds. Our own config takes about 3 seconds. If the checker later accepts a dependency-cruiser config file, `mc-check` can point at `.dependency-cruiser.cjs` and nothing else changes.

**Known gap.** dependency-cruiser does not read `import.meta.glob()` patterns. Globs are rare (theme resources in their own folder); review catches the rest.

**Rule table (encoded in `.dependency-cruiser.cjs`)**

| Importer | May import | Must not import |
| --- | --- | --- |
| `shared/` | `shared/`, `zod/mini`, **types** from `react` | full `zod`, `zustand*`, `immer`, UI libraries, `firebase`, `phaser`, `kernel/`, `engine/`, `ui/`, `plugins/`, React at runtime |
| `shared/components/` | the above + `react`, `clsx`, `lucide-react` at runtime | same as `shared/` except runtime React and the UI libraries |
| `kernel/` (pure) | `kernel/`, `shared/`, `zustand/vanilla`, `zustand/middleware/immer`, `immer`, `zod/mini`, **types** from `react` | `zustand` (React bindings), full `zod`, UI libraries, `firebase`, `phaser`, `engine/`, `ui/`, `plugins/`, React at runtime |
| `kernel/firebase/` | the `kernel/` list + `firebase` | `react`, UI libraries, `phaser`, `engine/`, `ui/`, `plugins/` |
| `engine/` | `engine/`, `shared/`, `phaser` | `react`, `zustand*`, `immer`, `zod`, UI libraries, `firebase`, `kernel/`, `ui/`, `plugins/` |
| `ui/` | `ui/`, `kernel/sdk.ts`, `shared/`, `react`, `react-dom`, `zustand`, `immer`, `zod`, UI libraries | `firebase`, `phaser`, other `kernel/` files, `engine/`, `plugins/` |
| `plugins/lobby` | own folder, `kernel/sdk.ts`, `shared/`, **all of `engine/`**, `phaser`, `react`, `zustand`, `immer`, `zod`, UI libraries | `firebase`, other `kernel/` files, `ui/`, sibling plugins |
| `plugins/games/<name>` | own folder, `kernel/sdk.ts`, `shared/`, **`engine/kit.ts`**, `phaser`, `react`, `zustand`, `immer`, `zod`, UI libraries, its own extra packages (D19) | `firebase`, engine internals, other `kernel/` files, `ui/`, sibling plugins |
| `plugins/skins/<name>` | own folder (code + resources), `kernel/sdk.ts`, `shared/` | `phaser`, `engine/`, `react`, every library, `firebase`, `ui/`, sibling plugins (skins are data + resources, D12) |
| other `plugins/<name>` (chat, …) | own folder, `kernel/sdk.ts`, `shared/`, `engine/kit.ts`, `react`, `zustand`, `immer`, `zod`, UI libraries, its own extra packages (D19) | `firebase`, `phaser`, engine internals, other `kernel/` files, `ui/`, sibling plugins |
| `main.tsx` | everything | nothing (it is the composition root) |
| any `*.test.ts` | its layer's list + `vitest` | its layer's list |

"UI libraries" means `clsx` and `lucide-react`. Tailwind needs no import: it is plain class names, scanned from source files at build time.

**Verification done.** Temporary files with 14 different violations (Phaser in a skin, a sibling plugin import, `@/kernel/pluginHost.ts` from a plugin, `engine/world.ts` from a game, runtime React in `kernel/`, full `zod` and React-bound `zustand` in `kernel/`, Firebase outside the adapter, `lucide-react` and `kernel/` in `engine/`, `vitest` outside a test, an unresolvable package) were each reported with the rule name; `import type` from React, `zod/mini`, `zustand/vanilla`, `engine/kit.ts`, and `kernel/sdk.ts` were not. Stray `src/firebase.ts`, `src/utils/`, and `src/plugins/registry.ts` were reported by `mc-check`. ESLint reported a type-only import without `import type`. All temporary files were removed; `pnpm lint` and `mc-check` are clean.

> **Checkpoint 3:** ✅ boundary rules approved; tools switched to dependency-cruiser, ESLint, and `mc-check` (revision 7).

---

### Phase B: Shared layer and kernel

#### Step 4: `shared/types.ts`, `shared/assets.ts`, `shared/helpers.ts`

**Purpose.** Define the data shapes every layer agrees on, including the resource manifest from §4. No state, no Firebase, no Phaser.

**Files changed**

| File | Action | Change |
| --- | --- | --- |
| `apps/client/src/shared/types.ts` | Add | About 110 lines of types. |
| `apps/client/src/shared/assets.ts` | Add | About 140 lines: `zod/mini` schemas for the manifest and theme (§4.2–§4.3), types inferred from them with `z.infer`, plus `validateManifest()` and `resolveTheme()`. |
| `apps/client/src/shared/helpers.ts` | Add | About 60 lines of pure functions. |
| `apps/client/src/shared/assets.test.ts` | Add | About 80 lines: valid manifest, each kind of problem, theme fallback. |
| `apps/client/src/shared/helpers.test.ts` | Add | About 50 lines: `canonicalDmId`, `throttle` (fake timers), `formatShortTime` in JST, the two regexes. |

**Why zod here.** Skin and game manifests are the first data the app accepts from code it does not control directly. One schema gives both the TypeScript type and the runtime check, so they cannot drift apart. `zod/mini` is used because `shared/` ends up in the entry chunk: it has the same checks with a function-style API that tree-shakes.

**`types.ts` contents (sketch)**

```ts
import type { ComponentType } from 'react' // type-only (decision D1)

export type Uid = string
export type HexColor = `#${string}` // validated at runtime by isHexColor()
export type Facing = 'up' | 'down' | 'left' | 'right'

export interface GridPosition { x: number; y: number }

/** Matches RTDB /pos/{uid} compact keys (ARCHITECTURE.md §6). */
export interface PositionSample {
  x: number      // tile x
  y: number      // tile y
  f: Facing      // facing
  m: boolean     // moving
  t: number      // sender clock, ms (server-offset corrected in 2a)
}

export interface AvatarSpec {
  skin: HexColor
  hair: HexColor
  shirt: HexColor
  pants: HexColor
  hairStyle: 'short' | 'long' | 'none'
}

export interface User { uid: Uid; displayName: string; avatar: AvatarSpec }

export type SlotName = 'stage' | 'sidebar' | 'topbar' | 'modal'

/** Every cross-plugin event and its payload. */
export interface KernelEvents {
  'game:launch': { gameId: string; roomId: string }
  'game:exit': { gameId: string }
  'portal:enter': { portalId: string }
  'skin:changed': { skinId: string }
  'chat:open-dm': { uid: Uid }
  'chat:unread-changed': { total: number }
  'ui:toast': ToastRequest                 // rendered by ui/ in 2b; shown in the demo status panel in Milestone 1
}

export type ToastTone = 'info' | 'success' | 'warning' | 'error'
export interface ToastRequest {
  message: string                          // plain text, max 200 characters (longer is cut with "…")
  tone: ToastTone
  durationMs: number                       // 1,000–10,000; default 4,000
  source: string                           // plugin or game ID, filled in by the kernel, not the caller
}

export interface PortalSpec { id: string; label: string }

export type SlotComponent = ComponentType<Record<string, never>>

/** Removes everything a mount created. Must be safe to call more than once. */
export type Dispose = () => void

/** The framework-neutral surface contract shared by the lobby and mini games (D16). */
export type MountFn<R = void> = (container: HTMLElement, runtime: R) => Dispose

/** A value that changes over time, readable without React (used in GameRuntimeContext). */
export interface Readable<T> {
  get(): T
  subscribe(listener: (value: T) => void): () => void
}
```

**`assets.ts` contents.** The `AssetSource`, `FrameRef`, `AnimationSpec`, `AssetManifest`, `AssetRef`, and `LobbyTheme` types from §4, plus:

| Function | Behavior |
| --- | --- |
| `validateManifest(manifest)` | Accepts `unknown`. Runs the `zod/mini` schema (shapes, key pattern, positive sizes, non-empty URLs), then the cross-reference checks a schema cannot express (animations point at existing assets, sheet ranges inside `frameCount`). Returns readable problems with their path, for example `assets.portal.frameWidth: must be positive`. Empty list = valid. |
| `resolveTheme(theme, fallback)` | Returns a complete `LobbyTheme` plus the list of items taken from `fallback`. Items whose references do not validate are replaced, not passed on. |

**`helpers.ts` contents**

| Function | Behavior |
| --- | --- |
| `clamp(value, min, max)` | Bounded number. |
| `canonicalDmId(a, b)` | `dm_{min}_{max}`; throws if `a === b`. Used by chat rules in 2b/3. |
| `throttle(fn, ms)` | Leading and trailing call; returns `{ call, cancel }`. Used for the 5 Hz `/pos` writes later. |
| `formatShortTime(ms, now)` | `"14:05"` today, `"Dec 6"` otherwise; JST by default through `Intl`, overridable. |
| `isHexColor(value)` | `^#[0-9a-f]{6}$`, the same regex the security rules will use. |
| `isPluginId(value)` | `^[a-z][a-z0-9-]{0,63}$`, taken from the PoC registry. |

**Verify.** `pnpm check`, `pnpm test`.

> **Checkpoint 4:** ✅ shared contracts approved, especially the **asset manifest** and **theme contract**. Every skin and game will be written against them.

---

#### Step 5: `kernel/eventBus.ts`

**Purpose.** Let plugins communicate without importing each other.

**Files changed**

| File | Action | Change |
| --- | --- | --- |
| `apps/client/src/kernel/eventBus.ts` | Add | About 50 lines. |
| `apps/client/src/kernel/eventBus.test.ts` | Add | 5 unit tests. |

**API**

```ts
export interface EventBus<E> {
  emit<K extends keyof E>(type: K, payload: E[K]): void
  on<K extends keyof E>(type: K, handler: (payload: E[K]) => void): () => void
  clear(): void // removes every handler; ui/ calls it when a game's channel is disposed (D18)
}
const createEventBus = <E>(): EventBus<E> => …
```

**Behavior**

- Delivery is synchronous, in subscription order.
- Handlers are copied before dispatch, so subscribing or unsubscribing inside a handler does not skip or repeat anyone.
- A handler that throws is logged with `console.error` and does **not** stop the remaining handlers.
- `on()` returns an unsubscribe function; calling it twice is harmless.
- `clear()` drops every handler.

**Why not a library.** `mitt` (the usual choice) has no error isolation and no unsubscribe return value; wrapping it to add both is as long as the 40-line bus itself.

**Tests.** `eventBus.test.ts`: order, unsubscribe twice, changes during dispatch, a failing handler, `clear()`.

> **Checkpoint 5:** ✅ event bus semantics approved.

---

#### Step 6: `kernel/pluginHost.ts`

**Purpose.** The single owner of plugin registration and of the UI state plugins share.

**Files changed**

| File | Action | Change |
| --- | --- | --- |
| `apps/client/src/kernel/pluginHost.ts` | Add | About 260 lines (includes rate-limited `toast`). |
| `apps/client/src/kernel/contracts.ts` | Add | The plugin contract types from Step 7 (`SlotEntry`, `GamePlugin`, `KernelContext`, `PluginHostState`, …). Types only. Kept out of `sdk.ts` so `pluginHost.ts` can use them without an import cycle; `sdk.ts` re-exports them. |
| `apps/client/src/kernel/pluginHost.test.ts` | Add | 13 unit tests: boot and failure isolation, skin fallback, slots, sidebar and modal, toast defaults and rate limit, kernel-owned events, game launch rules, dispose. |

**State (held in a `zustand/vanilla` store)**

```ts
export interface PluginHostState {
  features: readonly string[]                       // booted feature plugin IDs
  games: Readonly<Record<string, GamePlugin>>
  skins: Readonly<Record<string, SkinPlugin>>
  failed: readonly { id: string; error: string }[]  // plugins rejected at boot or whose setup threw
  slots: Readonly<Record<SlotName, readonly SlotEntry[]>>
  skinId: string
  sidebar: string | null
  modal: ModalEntry | null
  activeGame: { gameId: string; roomId: string } | null
}
```

**Actions**

| Action | Rule |
| --- | --- |
| `boot(manifests)` | Validates every ID with `isPluginId` and uniqueness across all kinds. **Skins are also checked with `validateManifest`**; an invalid skin goes to `failed` with the problems listed. Registers skins and games, then runs feature `setup()` in order. A plugin whose `setup` throws is recorded in `failed` and skipped (D8). |
| `registerSlot(pluginId, slot, entry)` | Adds a slot entry sorted by `order`; returns an unregister function. |
| `setSkin(id)` | Ignored with a warning if the skin is not registered. Emits `skin:changed`. |
| `openModal(entry)` / `closeModal()` | One modal at a time. |
| `toggleSidebar(id)` | Opens that entry, or closes it if already open. |
| `toast(pluginId, message, options?)` | Emits `ui:toast` with `tone` (default `info`) and `durationMs` (default 4,000, clamped to 1,000–10,000). The message is treated as plain text and cut at 200 characters. `source` is set from the caller's plugin or game ID, so a game cannot pretend to be another feature. At most 3 toasts per source per 5 seconds; extras are dropped with a console warning, so a buggy game loop cannot flood the screen. |
| `launchGame(gameId, roomId)` / `exitGame()` | Fails if the game is not registered or `roomId` does not match `^[A-Za-z0-9-]{1,64}$`. Emits `game:launch` / `game:exit`. |
| `dispose()` | Runs plugin teardowns in reverse boot order and clears plugin-owned slots and listeners. Used for Vite hot reload. |

**Scoped plugin context.** One per feature plugin:

```ts
const ctx: KernelContext = {
  pluginId: 'chat',
  events: scopedEvents,          // on() calls are tracked and removed on dispose
  slots: { register: (slot, entry) => registerSlot('chat', slot, entry) },
  host: {
    setSkin, openModal, closeModal, toggleSidebar, launchGame, exitGame, getState, subscribe,
    toast: (message, options) => toast('chat', message, options),   // source is fixed to this plugin
  },
}
```

**Decisions made while implementing (revision 7).**

- **Kernel-owned events.** A plugin's `ctx.events.emit` refuses `ui:toast`, `skin:changed`, `game:launch`, and `game:exit` with a warning; those go through `ctx.host`, which sets `source` and checks the rules. Without this, a plugin could emit a toast that claims another source.
- **Stale cached skin.** `boot` falls back to `default`, then to any registered skin, when `initialSkinId` is not registered.
- **Launching while a game is open** first exits the open game (`game:exit`), then launches.
- **`boot` runs once**; a second call throws.
- **No immer here.** Immer freezes state, and the store holds plugin objects such as `React.lazy` components, which React mutates internally. Plain spreads are short enough for these updates.

**Why the host does not touch `localStorage`.** `main.tsx` reads the cached skin ID, passes it in, and subscribes to save changes.

> **Checkpoint 6:** ✅ state shape and action rules approved.

---

#### Step 7: `kernel/sdk.ts`

**Purpose.** The facade: the only kernel file plugins and the UI may import.

**Files changed**

| File | Action | Change |
| --- | --- | --- |
| `apps/client/src/kernel/sdk.ts` | Add | About 20 lines: `defineFeature`, `defineGame`, `defineSkin`, `createKernel`, `createEventBus` (for `ui/` game channels), and type re-exports of `shared/` and `kernel/contracts.ts`. The contract types themselves live in `contracts.ts` (Step 6). |
| `apps/client/src/kernel/sdk.test.ts` | Add | `createKernel` wiring, and a type test that `defineGame<C>` gives the scene a `GameRuntimeContext<C>`. |

**Contents**

- `export type * from '../shared/types.ts'` and `export type * from '../shared/assets.ts'`.
- Service interfaces: `EventBus`, `KernelContext`, `HostApi`, `SlotEntry`, `ModalEntry`, and `GameRoom<T>` (`subscribe`, `transact`), the room port carried over from the PoC's `core/games.ts`.
- Plugin contracts from ARCHITECTURE.md §5, updated for the shared mount contract (D16):

```ts
/** A slot entry is either a React component or a framework-neutral surface. */
export type SlotEntry = { id: string; order: number } & (
  | { Component: SlotComponent }          // sidebar, topbar, modal content (React)
  | { mount: MountFn }                    // the lobby's stage surface (Phaser)
)

export interface GameActions {
  exit(): void
  visit(uid: Uid): void
  invite(uid: Uid): Promise<void>
  chat(uid: Uid): void
  toast(message: string, options?: { tone?: ToastTone; durationMs?: number }): void   // source = this game
}

/** Per-game typed channel between a scene and its overlay (D18). Same semantics as EventBus. */
export type GameChannel<C> = EventBus<C>

export interface GameRuntimeContext<C = Record<string, never>> {
  me: User
  teammates: Readable<readonly User[]>
  location: { gameId: string; roomId: string; playerId?: string }
  now(): number                                        // server-offset corrected (2a)
  openRoom<T>(roomId: string): GameRoom<T>             // implemented in 2a; type only now
  events: EventBus<KernelEvents>
  actions: GameActions
  channel: GameChannel<C>                              // talk to this game's overlay; cleared on dispose
}

/** What a scene game's lazy module exports. */
export interface GameModule<C = Record<string, never>> { mount: MountFn<GameRuntimeContext<C>> }

/** Props for an optional React overlay drawn above a scene game's canvas (D18). */
export interface GameOverlayProps<C = Record<string, never>> {
  runtime: GameRuntimeContext<C>                       // same object the scene received, including channel
}

interface GameBase {
  kind: 'game'; id: string; name: string; icon: string
  defaultRoomId: string; visitLabel?: string; supportsInvite?: boolean   // names from the PoC GamePlugin
  lobbyPortal?: { label: string }
}
export type GamePlugin<C = Record<string, never>> =
  | (GameBase & {
      layout: 'scene'                                  // Phaser (or any engine), no React required
      load(): Promise<GameModule<C>>
      overlay?: LazyExoticComponent<ComponentType<GameOverlayProps<C>>>   // optional React panel layer (D18)
    })
  | (GameBase & { layout: 'panel'; View: LazyExoticComponent<ComponentType<GameRuntimeContext>> }) // React DOM game

/** Typed helper: defineGame<FarmChannel>({ … }) checks that scene and overlay agree on channel events. */
export function defineGame<C = Record<string, never>>(game: GamePlugin<C>): GamePlugin<C>
```

  - `FeaturePlugin { kind: 'feature'; id; setup(ctx): () => void }`
  - `SkinPlugin { kind: 'skin'; id; name; tokens; loadStyles?; lobby: LobbyTheme }`
- Identity helpers for type inference: `defineFeature()`, `defineGame()`, `defineSkin()`.
- `createKernel({ initialSkinId })` returns `{ events, host }`. Only `main.tsx` calls it.

**Rules the future `ui/` (2b) must follow when calling `mount`** (written here so the contract is complete):

1. Render one empty `<div>` that fills the surface area, call `mount(div, runtime)` once after it is attached, and call the returned `Dispose` on unmount.
2. Wrap the call in `try`/`catch`; if `mount` throws or the lazy `load()` fails, show "This game could not open" (the PoC's `GameBoundary` message) and keep the rest of the app running.
3. Never re-call `mount` because React re-rendered; pass changing data through `Readable` values in `runtime`.
4. Create **one channel per mounted game** with `createEventBus()`, put it in `runtime.channel`, and clear it when the game is disposed (D18).
5. If the game has an `overlay`, render it in a layer above the canvas with the **same** `runtime`. The overlay layer lets pointer events pass through to the canvas except on the overlay's own elements, so the game stays playable around a panel. An overlay that throws is caught separately; the game keeps running without it.
6. Render `ui:toast` events in one toast area above everything (games, overlays, modals), using `source` to label where a toast came from.

**Verify.** `pnpm check`, `pnpm test`.

> **Checkpoint 7:** public SDK surface approved, including the `mount` contract, `GameRuntimeContext` (with `toast` and `channel`), the optional `overlay` (D18), and the six `ui/` rules.

---

### Phase C: Engine and game kit

#### Step 8: `engine/world.ts`

**Purpose.** The logical tile map: walls, floor, spawn point, and portals. Pure TypeScript, no Phaser.

**Files changed**

| File | Action | Change |
| --- | --- | --- |
| `apps/client/src/engine/world.ts` | Add | About 120 lines. |

**Map format**

| Character | Meaning |
| --- | --- |
| `#` | wall (blocked) |
| `.` | floor |
| `S` | spawn (floor) |
| `A`–`Z` (except `S`) | portal tile (walkable). Tiles with the same letter form one portal. |

**API**

```ts
export interface TileMapSpec { rows: string[]; portals: Record<string, PortalSpec> }
export interface Portal extends PortalSpec { tiles: GridPosition[] }
export interface World {
  width: number; height: number; spawn: GridPosition; portals: Portal[]
  isWalkable(x: number, y: number): boolean     // false outside the map
  portalAt(x: number, y: number): Portal | null
  tileAt(x: number, y: number): 'wall' | 'floor' | 'portal'
}
export function createWorld(spec: TileMapSpec): World
export function step(world: World, from: GridPosition, facing: Facing): GridPosition // `from` if blocked
```

`createWorld` throws a clear error (with row and column) for uneven rows, zero or several spawns, a portal letter with no entry in `portals`, or an unknown character. Phaser can load Tiled-editor maps natively, so a Tiled loader that produces the same `World` can be added later if hand-written maps become painful.

> **Checkpoint 8:** map format approved.

---

#### Step 9: `engine/interpolation.ts`

**Purpose.** Turn tile-by-tile movement (local) and 5 Hz network samples (remote) into smooth positions and walk animation. Pure TypeScript, no Phaser.

**Files changed**

| File | Action | Change |
| --- | --- | --- |
| `apps/client/src/engine/interpolation.ts` | Add | About 140 lines. |

**Shared output**

```ts
export interface MotionState {
  px: number; py: number      // float tile units
  facing: Facing
  moving: boolean
  frame: 0 | 1 | 2            // 0 = stand, 1/2 = walk; sequence 0,1,0,2
}
```

**Local motion: `createLocalMotion(world, start, { stepMs = 150 })`**

- `setDirection(dir | null)` records the held direction.
- `update(dtMs)`: when on a tile and a direction is held, face it and ask `step()` for the next tile. If free, animate there over `stepMs`; if blocked, only turn.
- `onStep(callback)` fires once per tile reached (portals now, `/pos` writes in 2b).
- `tile` getter: the current logical tile.

**Remote motion: `createRemoteMotion(firstSample, { speedTilesPerSec = 6.67, snapTiles = 3 })`**

- `push(sample)` sets a new target; samples with an older `t` are ignored.
- `update(dtMs)` moves toward the target at walking speed; if the gap exceeds `snapTiles`, it snaps.
- Animation stops at the target when the last sample said `m: false`.

This "chase the latest target" approach is decision D3.

> **Checkpoint 9:** movement feel parameters approved (`stepMs`, speed, snap distance).

---

#### Step 10: `engine/assetLoader.ts` (SVG and sprite support)

**Purpose.** The adapter between the data-only manifest (§4) and Phaser. This is where "support both SVG images and sprites" is implemented.

**Files changed**

| File | Action | Change |
| --- | --- | --- |
| `apps/client/src/engine/assetLoader.ts` | Add | About 170 lines. |

**API**

```ts
export interface LoadOptions {
  namespace: string               // e.g. 'theme:default', 'game:qq-farm'; prefixes every texture key
  resolution?: number             // default: window.devicePixelRatio, capped at 3
}
/** Queue every asset in scene.load. Call from preload(), or call loadNow() outside preload. */
export function queueManifest(scene: Phaser.Scene, manifest: AssetManifest, options: LoadOptions): void
/** Load at runtime (e.g. theme switch) and resolve when done; rejects with the failed file list. */
export function loadManifestNow(scene: Phaser.Scene, manifest: AssetManifest, options: LoadOptions): Promise<void>
/** Create Phaser animations from manifest.animations (after loading). */
export function createAnimations(scene: Phaser.Scene, manifest: AssetManifest, options: LoadOptions): void
/** Turn an AssetRef into what Phaser needs: texture key + frame, or animation key. */
export function resolveRef(ref: AssetRef, namespace: string): { texture: string; frame?: string | number } | { animation: string }
/** Remove every texture and animation in a namespace (theme switch, scene shutdown). */
export function unloadNamespace(scene: Phaser.Scene, namespace: string): void
```

**Mapping to Phaser**

| Manifest kind | Phaser call | Extra handling |
| --- | --- | --- |
| `svg` | `load.svg(key, url, { width: w * res, height: h * res })` | Rasterised at the display size × device pixel ratio, then shown at `w × h`, so it is sharp on high-DPI screens. |
| `image` | `load.image(key, url)` | — |
| `spritesheet` | `load.spritesheet(key, url, { frameWidth, frameHeight, endFrame })` | — |
| `atlas` | `load.atlas(key, url, dataUrl)` | — |
| `filter: 'pixel'` | after load: `texture.setFilter(NEAREST)` | Set **per texture**, so smooth SVG art and pixel sprites can share one scene. |
| animation, frame range | `anims.create({ frames: generateFrameNumbers(key, { start, end }) })` | — |
| animation, frame list | `anims.create({ frames: [{ key, frame }, …] })` | Frames may come from different images (the PoC starship pattern). |

**Error handling.** `validateManifest` runs first; invalid manifests never reach Phaser. A file that fails to download is reported with its key and URL; the caller decides whether to fall back (the lobby falls back to the default theme).

**Data URLs.** Vite may inline small resources as `data:` URLs. The loader accepts both normal and `data:` URLs; Step 15 confirms SVG data URLs load correctly in Phaser 4, and otherwise we turn inlining off for `.svg` in `vite.config.ts` (risk table, §12).

> **Checkpoint 10:** asset loader approved, especially the SVG sizing rule and per-texture filtering.

---

#### Step 11: `engine/host.ts` and `engine/input.ts`

**Purpose.** One safe way to create and destroy a Phaser game in any container (taken from the PoC's `PhaserHost.tsx`, without React), and keyboard input that does not steal keys from chat.

**Files changed**

| File | Action | Change |
| --- | --- | --- |
| `apps/client/src/engine/host.ts` | Add | About 110 lines. |
| `apps/client/src/engine/input.ts` | Add | About 70 lines. |

**`host.ts` API**

```ts
export interface PhaserHostOptions {
  scenes: Phaser.Types.Scenes.SceneType[]
  label: string                    // accessible name for the canvas (from the PoC)
  background?: HexColor
  dom?: boolean                    // Phaser DOM elements (§3.6, way 2)
}
export interface PhaserHandle {
  readonly ready: Promise<Phaser.Game>
  pause(): void                    // stops the loop; used for the lobby while a game is open
  resume(): void
  destroy(): void                  // safe at any time, including before ready
}
export function createPhaserHost(container: HTMLElement, options: PhaserHostOptions): PhaserHandle
```

**Behavior, carried over from the PoC and extended**

- `Phaser.AUTO` renderer, `Scale.RESIZE`, no banner, audio off by default.
- A `ResizeObserver` resizes the game with its container (PoC behavior).
- After boot, the canvas gets `tabIndex = 0`, `role="application"`, and `aria-label` (PoC behavior).
- If Phaser throws during start, the error is captured and exposed so the caller can show a message (PoC behavior).
- **New:** `destroy()` before boot is handled, so React StrictMode's mount, unmount, remount in development never leaves an orphan canvas.
- **New:** `pause()`/`resume()` for the lobby while a mini game is open.

**`mountPhaser()` (also in `host.ts`): Phaser scenes → `MountFn` (D16)**

```ts
export interface MountPhaserOptions<R> {
  scenes(runtime: R): Phaser.Types.Scenes.SceneType[]   // scenes are built per mount, with the runtime
  label: string
  background?: HexColor
  dom?: boolean                                         // enable Phaser DOM elements (this.add.dom), default false
  onReady?(handle: PhaserHandle, runtime: R): void      // e.g. the lobby keeps the handle to pause/resume
}
export function mountPhaser<R>(options: MountPhaserOptions<R>): MountFn<R>
```

`mountPhaser` returns a function that, when called with a container and runtime, runs `createPhaserHost(container, …)` and returns `handle.destroy` as the `Dispose`. It exists so that a scene game's whole entry point is one call. `PhaserHostOptions` gains the same `dom` flag, which sets Phaser's `dom: { createContainer: true }` so HTML elements can live in the game world and follow the camera (§3.6, way 2). The DOM container is removed with the game on `destroy()`.

**`input.ts` API**

```ts
export interface DirectionInput {
  direction(): Facing | null       // Arrow keys and WASD; most recently pressed wins
  onPress(key: string, fn: () => void): () => void
  destroy(): void
}
export function createDirectionInput(scene: Phaser.Scene): DirectionInput
```

- **Does not capture keys globally.** Phaser normally calls `preventDefault` on keys it listens to, which would break typing arrows or spaces in chat. Global capture is turned off.
- Ignores keys while focus is in an `input`, `textarea`, `select`, or `contenteditable` element.
- Clears held keys on window `blur`, so the avatar does not keep walking after a tab switch.

> **Checkpoint 11:** host lifecycle and input approved.

---

#### Step 12: `engine/pixelAvatar.ts`

**Purpose.** Build pixel characters from an `AvatarSpec`, with walk frames for four directions, as Phaser sprite sheets. The avatar editor (2b) and games reuse it.

**Files changed**

| File | Action | Change |
| --- | --- | --- |
| `apps/client/src/engine/pixelAvatar.ts` | Add | About 180 lines (most of it pixel templates). |

**Design**

- **Original 16×16 templates** written as character grids. Each letter is a palette slot: `k` outline, `s` skin, `h` hair, `c` shirt, `p` pants, `.` transparent. Templates for `down`, `up`, `right`; `left` is `right` mirrored.
- Three frames per direction (stand, left foot, right foot), made by swapping the leg rows. Hair styles swap the hair rows.
- `buildAvatarPixels(spec)`: pure function returning RGBA bytes for all 12 frames.
- `ensureAvatarTexture(scene, spec)`: draws the 12 frames onto one canvas, adds it to Phaser's texture manager as a sprite sheet with `filter: 'pixel'`, keyed by the spec (so 30 teammates = at most 30 textures), and creates `walk-down`, `walk-up`, `walk-left`, `walk-right` animations for that key.
- `normalizeAvatarSpec(input)`: lowercases colors, replaces invalid ones with defaults, fills missing fields, so bad remote data cannot crash rendering.

**Template format (down, standing)**

```text
.....kkkkkk.....
....khhhhhhk....
...khhhhhhhhk...
...khssssssk....
...ksskssksk....   k = outline, s = skin
...kssssssssk...   h = hair, c = shirt
....kssssssk....   p = pants
.....kkkkkk.....
....kcccccck....
...kcccccccck...
...kckcccckck...
...kskcccckskk..
....kppppppk....
....kppkkppk....
....kppk.kppk...
.....kk...kk....
```

(Final pixel art is tuned during implementation; this shows the format.) Theme-supplied avatar sprite sheets are a later extension (§13).

> **Checkpoint 12:** avatar format and look approved.

---

#### Step 13: `engine/scenes/LobbyScene.ts`

**Purpose.** The lobby's Phaser scene: tiles, portals, avatars, name tags, camera, and live theme switching.

**Files changed**

| File | Action | Change |
| --- | --- | --- |
| `apps/client/src/engine/scenes/LobbyScene.ts` | Add | About 220 lines. |

**API**

```ts
export interface LobbyEntity {
  id: string; spec: AvatarSpec; motion: MotionState; label?: string; isSelf?: boolean
}
export interface LobbySceneConfig {
  world: World
  theme: LobbyTheme
  fallbackTheme: LobbyTheme        // the default skin's theme
  tileSize?: number                // screen pixels per tile, default 32 (D7)
  onFrame?(dtMs: number): void     // caller updates motions here
  onThemeFallback?(missing: string[]): void
}
export class LobbyScene extends Phaser.Scene {
  constructor(config: LobbySceneConfig)
  setEntities(entities: readonly LobbyEntity[]): void   // add/remove/update by id
  setTheme(theme: LobbyTheme): Promise<void>            // loads new resources, swaps, unloads old
}
```

**How it draws**

1. `preload()` queues the theme manifest through `assetLoader` under namespace `theme:<id>`.
2. **Tile layer:** one image or sprite per tile from `theme.floor` / `theme.wall` (with stable per-position variation when the theme gives several), scaled to `tileSize`. The static layer is drawn once into a `RenderTexture`, so 200+ tiles cost one draw per frame.
3. **Portals:** a sprite per portal tile playing `theme.portal` (still frame or animation).
4. **Avatars:** one sprite per entity using `ensureAvatarTexture`; each frame sets position from `motion.px/py`, picks the walk animation for `motion.facing`, and `setDepth(py)` so lower characters overlap higher ones.
5. **Name tags:** text above each avatar, colored by `theme.nameTag`.
6. **Camera:** follows the `isSelf` sprite, bounded to the map, with rounded pixels.
7. **Theme switch:** `setTheme()` resolves the new theme against the fallback, loads it with `loadManifestNow`, swaps textures on existing objects, re-renders the tile layer, then unloads the old namespace. Positions, avatars, and the camera do not move.
8. **Shutdown:** unloads every namespace it loaded and removes its listeners.

> **Checkpoint 13:** lobby scene approved.

---

#### Step 14: `engine/kit.ts` (public game kit)

**Purpose.** The single engine entry that mini games and non-lobby plugins may import.

**Files changed**

| File | Action | Change |
| --- | --- | --- |
| `apps/client/src/engine/kit.ts` | Add | About 20 lines of re-exports. |

**Exports**

| Export | From | Use |
| --- | --- | --- |
| `mountPhaser`, `MountPhaserOptions` | `host.ts` | **The usual entry point**: turns a game's scenes into its `mount` function (D16) |
| `createPhaserHost`, `PhaserHandle` | `host.ts` | Lower-level control (pause/resume, multiple hosts) |
| `queueManifest`, `loadManifestNow`, `createAnimations`, `resolveRef`, `unloadNamespace` | `assetLoader.ts` | Loading a game's SVGs, images, sprite sheets, atlases |
| `createDirectionInput` | `input.ts` | Games with keyboard control |
| `ensureAvatarTexture`, `buildAvatarPixels`, `normalizeAvatarSpec` | `pixelAvatar.ts` | Showing teammates in a game; chat thumbnails; avatar editor |

Not exported: `world.ts`, `interpolation.ts`, `scenes/LobbyScene.ts` (lobby-specific). Games import Phaser itself directly from `phaser` for scenes, sprites, tweens, and text, using Phaser's own documentation.

> **Checkpoint 14:** kit surface approved. This is what mini game authors build against.

---

### Phase D: Themes, demo, and wrap-up

#### Step 15: Theme skins with real resources

**Purpose.** Prove the resource model end to end with real files: one skin uses **SVG tiles and a PNG sprite sheet**, the other uses **different SVG tiles and an animation built from separate SVG frames**. Pulled forward from 2b/4 because theme resources are the point of this revision (decision D15).

**Files changed**

| File | Action | Change |
| --- | --- | --- |
| `apps/client/src/plugins/skins/default/plugin.ts` | Add | `defineSkin` with CSS tokens and `lobby: LobbyTheme` (about 50 lines). |
| `apps/client/src/plugins/skins/default/assets/floor.svg` | Add | Original 32×32 floor tile. |
| `apps/client/src/plugins/skins/default/assets/floor-alt.svg` | Add | Floor variation. |
| `apps/client/src/plugins/skins/default/assets/wall.svg` | Add | Wall tile. |
| `apps/client/src/plugins/skins/default/assets/portal-sheet.png` | Add | 4-frame portal sprite sheet, 128×32 (32×32 frames), `filter: 'pixel'`. Created once with a throwaway script; the script is not committed. |
| `apps/client/src/plugins/skins/dev-night/plugin.ts` | Add | Second theme (about 45 lines). **Temporary**: deleted in 2b or turned into the Milestone 4 second skin. |
| `apps/client/src/plugins/skins/dev-night/assets/{floor,wall}.svg` | Add | Night-colored tiles. |
| `apps/client/src/plugins/skins/dev-night/assets/portal-{1,2,3}.svg` | Add | Three separate frames for a frame-list animation. |

All art is original and simple; it exists to prove the pipeline, not as final art.

**Example: `default/plugin.ts`**

```ts
import { defineSkin } from '../../../kernel/sdk.ts'
import floor from './assets/floor.svg?url'
import floorAlt from './assets/floor-alt.svg?url'
import wall from './assets/wall.svg?url'
import portalSheet from './assets/portal-sheet.png?url'

export default defineSkin({
  kind: 'skin',
  id: 'default',
  name: 'Default',
  tokens: { '--surface': '#1d2330', '--accent': '#6ac6ff' },
  lobby: {
    tileSize: 32,
    manifest: {
      assets: {
        'floor': { kind: 'svg', url: floor, width: 32, height: 32 },
        'floor-alt': { kind: 'svg', url: floorAlt, width: 32, height: 32 },
        'wall': { kind: 'svg', url: wall, width: 32, height: 32 },
        'portal': { kind: 'spritesheet', url: portalSheet, frameWidth: 32, frameHeight: 32, frameCount: 4, filter: 'pixel' },
      },
      animations: {
        'portal-spin': { frames: { asset: 'portal', start: 0, end: 3 }, frameRate: 8 },
      },
    },
    floor: [{ asset: 'floor' }, { asset: 'floor-alt' }],
    wall: { asset: 'wall' },
    portal: { animation: 'portal-spin' },
    nameTag: { color: '#ffffff', background: '#1d2330' },
  },
})
```

**Verify.** `pnpm check`, `pnpm test` (the guard now checks real skin folders), and `pnpm build` lists the SVG and PNG files as hashed assets.

> **Checkpoint 15:** theme structure and example resources approved.

---

#### Step 16: Temporary browser demo in `main.tsx`

**Purpose.** Show the kernel, skins, lobby scene, and game kit working together in a real browser. Small, and **replaced in 2b** by `plugins/lobby` and `ui/` (decision D2).

**Files changed**

| File | Action | Change |
| --- | --- | --- |
| `apps/client/src/main.tsx` | Modify | Composition root plus demo (about 170 lines). |
| `apps/client/src/index.css` | Modify | Canvas fills the window; status panel and mini-game overlay styles. |

**What `main.tsx` does**

1. Reads the cached skin ID from `localStorage` (inside `try`/`catch`).
2. `createKernel()`, then `host.boot()` with the plugins found by `import.meta.glob('./plugins/**/plugin.ts')`: **two skins** in Milestone 1.
3. Loads the engine with `import()`, so Phaser lands in its own chunk.
4. Builds the lobby surface with `mountPhaser({ scenes: () => [new LobbyScene(…)], onReady })` and calls the resulting `mount(lobbyDiv)`, exactly as `ui/` will call the lobby's `stage` slot in 2b (D16). `onReady` keeps the handle for pause/resume.
5. Keyboard direction → `localMotion` each frame; a timer sends the fake teammate's position every 200 ms (5 Hz) through `remoteMotion.push()`.
6. **`T` cycles skins** through `host.setSkin()`. A store subscription calls `scene.setTheme()` and saves the choice.
7. `localMotion.onStep()` → on a portal tile, `events.emit('portal:enter', { portalId })`.
8. **Mini-game check.** On `portal:enter`, the lobby is paused and an overlay opens. The demo mini game is written the way a real scene game will be: a `GameModule` whose `mount` comes from `kit.mountPhaser()`, using only `engine/kit.ts` and `phaser` (your avatar plus stars, an SVG asset, to click, with a counter). `main.tsx` calls `mount(overlayDiv, demoRuntime)`; `Esc` calls the returned `Dispose` and resumes the lobby. The module lives inside `main.tsx` for now (root allowlist) and is not a registered plugin.
   - **HTML from the game (§3.6):** the star game is mounted with `dom: true` and shows a small HTML label that follows a star (`this.add.dom`), and every 5 stars it calls `runtime.actions.toast('5 stars!', { tone: 'success' })`.
9. A small React panel reads the plugin host store with `useStore` from `zustand` (the pattern `ui/` will use) and shows plugin count, skin ID, fallbacks used, the last event, and **the last toast with its source** (standing in for `ui/`'s toast area until 2b).
10. `import.meta.hot?.dispose()` destroys both hosts and the kernel host, so hot reload does not duplicate games.

See [§8.1](#81-the-browser-demo) for what you will see.

> **Checkpoint 16:** demo reviewed in the browser.

---

#### Step 17: Documentation and definition of done

**Purpose.** Keep the docs matching the code and confirm the milestone is complete.

**Files changed**

| File | Action | Change |
| --- | --- | --- |
| `docs/PLAN.md` | Modify | Milestone 1 says "Phaser game kit and theme resources" instead of "pure TS 2D engine"; mark complete with a link to this plan. |
| `docs/ARCHITECTURE.md` | Modify | §1–§3: `engine/` is a Phaser-based game kit; update the file tree (`renderer.ts` → `assetLoader.ts`, `host.ts`, `input.ts`, `scenes/LobbyScene.ts`, `kit.ts`; add `shared/assets.ts`). §4: add the `phaser` and resource-import rules, games import `engine/kit.ts`, skins are data + resources, and type-only `react` imports are allowed in `shared/` and `kernel/`. §5: skin contract becomes `LobbyTheme` with an asset manifest (SVG, image, sprite sheet, atlas, animations); game contract becomes `layout: 'scene'` + `load()` → `{ mount }` or `layout: 'panel'` + `View`, and slot entries accept `Component` or `mount` (D16); add the two-layer diagram from §3.4; document the three ways a game can show HTML, the optional `overlay` + `channel` (D18), and `toast` (§3.6). Note the Phaser Arcade-build alias (D17). §8: add `corepack pnpm test`. §9: note skins pulled into Milestone 1 and the temporary demo. |
| `docs/plans/milestone-1-implementation-plan.md` | Modify | Status → "Implemented", with any deviations recorded. |

**Verify.** Run the full definition of done (§10).

> **Checkpoint 17:** milestone sign-off.

---

## 8. Demo and examples

### 8.1 The browser demo

Run:

```powershell
corepack pnpm dev
```

Expected result (not built yet; this describes the target):

```text
┌──────────────────────────────────────────────────────────────┐
│ ####################                   ┌───────────────────┐ │
│ #..................#                   │ Kernel            │ │
│ #..@...............#  @ = you          │ plugins: 2 skins  │ │
│ #..........GG......#  & = fake         │ skin: default (T) │ │
│ #....&.....GG......#      teammate     │ fallbacks: none   │ │
│ #..................#  G = portal       │ last event:       │ │
│ ####################      (animated)   │ portal:enter G    │ │
│                                        └───────────────────┘ │
└──────────────────────────────────────────────────────────────┘
```

What to try:

| Action | Expected behavior | What it proves |
| --- | --- | --- |
| Hold an arrow key or WASD | Avatar walks tile by tile with a walk animation | World, local motion, input, avatar sheets |
| Walk into a wall | Avatar turns to face it and stops | Collision |
| Watch the fake teammate | Moves smoothly with only 5 updates per second | Remote smoothing |
| Look at the portal | Default skin: 4-frame **sprite-sheet** animation | `spritesheet` + frame-range animation |
| Press `T` | Tiles change to the night theme without moving anything; portal now animates from **3 separate SVGs** | Theme switching, `svg`, frame-list animation, unloading old textures |
| Zoom the browser to 200% | SVG tiles stay sharp | SVG rasterised at device pixel ratio |
| Remove `wall` from `dev-night` and reload | Night floor with default walls; panel shows `fallbacks: wall` | Fallback to the default skin |
| Step onto `G` | Panel shows `portal:enter G`; mini game opens | Event bus, `pause()` |
| Click stars | Counter goes up | A scene game built only from `kit.mountPhaser()` + `phaser`, with an SVG asset and no React (D16) |
| Watch the HTML label near a star | Label stays attached while the star moves | Phaser DOM element (§3.6, way 2) |
| Collect 5 stars | Panel shows `toast: "5 stars!" (success, from demo-stars)` | `actions.toast` → `ui:toast` path, with `source` set by the kernel |
| Collect stars very fast | No more than 3 toasts per 5 seconds | Toast rate limit |
| Press `Esc` | Overlay closes, lobby resumes where you were | The `Dispose` returned by `mount`, then `resume()` |
| Open and close the mini game 10 times | No slowdown; memory stays flat | No leaked games, textures, or WebGL contexts |
| Type in a text field (browser devtools or a test input) | Avatar does not move; arrows work in the field | Input focus guard, no global capture |
| Edit `engine/scenes/LobbyScene.ts` while running | Hot reload; no second canvas | Cleanup on hot reload |

### 8.2 Example: the demo map

```ts
const demoMap: TileMapSpec = {
  rows: [
    '####################',
    '#..................#',
    '#..S...............#',
    '#..........GG......#',
    '#..........GG......#',
    '#..................#',
    '####################',
  ],
  portals: { G: { id: 'gomoku', label: 'Gomoku' } },
}
const world = createWorld(demoMap)
step(world, { x: 1, y: 1 }, 'up')    // → { x: 1, y: 1 } (wall above: blocked)
step(world, { x: 3, y: 2 }, 'right') // → { x: 4, y: 2 }
world.portalAt(11, 3)?.id            // → 'gomoku'
```

### 8.3 Example: the same animation, two resource styles

Sprite sheet (one file, frames side by side):

```ts
assets: { 'portal': { kind: 'spritesheet', url: sheetUrl, frameWidth: 32, frameHeight: 32, frameCount: 4, filter: 'pixel' } },
animations: { 'portal-spin': { frames: { asset: 'portal', start: 0, end: 3 }, frameRate: 8 } },
```

Separate SVG files (the PoC starship style, but with SVG):

```ts
assets: {
  'portal-1': { kind: 'svg', url: p1, width: 32, height: 32 },
  'portal-2': { kind: 'svg', url: p2, width: 32, height: 32 },
  'portal-3': { kind: 'svg', url: p3, width: 32, height: 32 },
},
animations: { 'portal-glow': { frames: [{ asset: 'portal-1' }, { asset: 'portal-2' }, { asset: 'portal-3' }], frameRate: 6, yoyo: true } },
```

The lobby scene only sees `portal: { animation: '…' }` and does not care which style was used.

### 8.4 Example: remote smoothing trace

Fake teammate walking right; samples every 200 ms; speed 6.67 tiles/s.

| Time (ms) | Sample received | Target x | Rendered `px` | `moving` |
| --- | --- | --- | --- | --- |
| 0 | `{ x: 5, m: true }` | 5 | 5.00 | true |
| 200 | `{ x: 6, m: true }` | 6 | 5.00 → starts moving | true |
| 300 | — | 6 | 5.67 | true |
| 350 | — | 6 | 6.00 (arrived) | true |
| 400 | `{ x: 7, m: true }` | 7 | 6.00 → 7.00 by ~550 | true |
| 600 | `{ x: 7, m: false }` | 7 | 7.00 | false (stand frame) |
| 800 | `{ x: 12, m: false }` | 12 | **snaps** to 12 (gap 5 > 3) | false |

### 8.5 Example: the PoC farm rewritten against the kit (Milestone 4, for illustration)

Not created in Milestone 1. It shows how the PoC's hand-written `assets.ts` + `preload()` becomes a manifest:

```ts
// plugins/games/qq-farm/assets.ts
import type { AssetManifest } from '../../../kernel/sdk.ts'
import background from './assets/farm-background.webp?url'
import plot from './assets/farm-plot.webp?url'
import crops from './assets/crops-sheet.webp?url'   // 3×3 sheet instead of 9 separate files
import coin from './assets/coin.svg?url'            // icons can now be SVG

export const farmManifest: AssetManifest = {
  assets: {
    'background': { kind: 'image', url: background },
    'plot': { kind: 'image', url: plot },
    'crops': { kind: 'spritesheet', url: crops, frameWidth: 192, frameHeight: 256, frameCount: 9 },
    'coin': { kind: 'svg', url: coin, width: 30, height: 30 },
  },
}
```

```ts
// plugins/games/qq-farm/FarmScene.ts
import Phaser from 'phaser'
import { queueManifest, resolveRef } from '../../../engine/kit.ts'
import type { GameRuntimeContext } from '../../../kernel/sdk.ts'
import { farmManifest } from './assets.ts'

export class FarmScene extends Phaser.Scene {
  constructor(private readonly runtime: GameRuntimeContext) { super('farm') }
  preload() { queueManifest(this, farmManifest, { namespace: 'game:qq-farm' }) }
  create() {
    const radishMature = resolveRef({ asset: 'crops', frame: 2 }, 'game:qq-farm')
    const room = this.runtime.openRoom<FarmState>(this.runtime.location.roomId)
    const stop = room.subscribe(state => this.render(state), error => this.showError(error))
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, stop)   // same cleanup rule as the PoC
    // … same scene code as the PoC, using radishMature.texture / .frame
  }
}
```

```ts
// plugins/games/qq-farm/game.ts  — the whole entry point; no React
import { mountPhaser } from '../../../engine/kit.ts'
import type { GameModule } from '../../../kernel/sdk.ts'
import { FarmScene } from './FarmScene.ts'

export const mount: GameModule['mount'] = mountPhaser({
  label: 'Farm game. Arrow keys select a plot, Enter uses it.',
  scenes: runtime => [new FarmScene(runtime)],
})
```

```ts
// plugins/games/qq-farm/plugin.ts
import { defineGame } from '../../../kernel/sdk.ts'

export default defineGame({
  kind: 'game',
  id: 'qq-farm',
  name: 'Garden',
  icon: '🌱',
  layout: 'scene',
  defaultRoomId: 'team-garden',
  visitLabel: 'Visit farm',
  load: () => import('./game.ts'),
})
```

Compared with the PoC (`Farm.tsx` + `PhaserHost.tsx` + `useMemo`/`useEffect` to keep the scene stable), the game no longer contains any React. Adding it needs **zero edits** to `kernel/`, `engine/`, `ui/`, or Firebase rules.

**Adding a React shop overlay to the same farm (D18, Milestone 4).** The scene stays Phaser; only the shop panel is React. The channel type makes both sides agree on event names and payloads:

```ts
// plugins/games/qq-farm/channel.ts
export interface FarmChannel {
  'shop:open': { coins: number; seeds: readonly SeedId[] }
  'shop:close': Record<string, never>
  'shop:buy': { seed: SeedId }
}
```

```ts
// in FarmScene (Phaser): open the shop, react to purchases
this.runtime.channel.emit('shop:open', { coins: state.coins, seeds: unlockedSeeds })
const off = this.runtime.channel.on('shop:buy', ({ seed }) => {
  this.plant(seed)
  this.runtime.actions.toast(`${seedName(seed)} planted`, { tone: 'success' })
})
this.events.once(Phaser.Scenes.Events.SHUTDOWN, off)
```

```tsx
// plugins/games/qq-farm/ShopOverlay.tsx (React)
import { useEffect, useState } from 'react'
import type { GameOverlayProps } from '../../../kernel/sdk.ts'
import type { FarmChannel } from './channel.ts'

export function ShopOverlay({ runtime }: GameOverlayProps<FarmChannel>) {
  const [shop, setShop] = useState<FarmChannel['shop:open'] | null>(null)
  useEffect(() => {
    const offOpen = runtime.channel.on('shop:open', setShop)
    const offClose = runtime.channel.on('shop:close', () => setShop(null))
    return () => { offOpen(); offClose() }
  }, [runtime])
  if (!shop) return null
  return (
    <section className="farm-shop" aria-label="Seed shop">
      <p>Coins: {shop.coins}</p>
      {shop.seeds.map(seed => (
        <button key={seed} onClick={() => runtime.channel.emit('shop:buy', { seed })}>{seedName(seed)}</button>
      ))}
      <button onClick={() => setShop(null)}>Close</button>
    </section>
  )
}
```

```ts
// plugins/games/qq-farm/plugin.ts
export default defineGame<FarmChannel>({
  kind: 'game', id: 'qq-farm', name: 'Garden', icon: '🌱', layout: 'scene',
  defaultRoomId: 'team-garden', visitLabel: 'Visit farm',
  load: () => import('./game.ts'),
  overlay: lazy(() => import('./ShopOverlay.tsx').then(m => ({ default: m.ShopOverlay }))),
})
```

Scene and overlay never import each other; a typo in an event name is a type error.

A panel game stays plain React, unchanged from the PoC style:

```ts
// plugins/games/gomoku/plugin.ts
export default defineGame({
  kind: 'game', id: 'gomoku', name: 'Gomoku', icon: '●', layout: 'panel', defaultRoomId: 'table-1',
  View: lazy(() => import('./Gomoku.tsx').then(m => ({ default: m.Gomoku }))),
})
```

### 8.6 Example: how a feature plugin uses the SDK (Milestone 2b, for illustration)

```ts
// plugins/chat/plugin.ts
import { defineFeature } from '../../kernel/sdk.ts'
import { ChatSidebar } from './ChatSidebar.tsx'

export default defineFeature({
  kind: 'feature',
  id: 'chat',
  setup(ctx) {
    ctx.slots.register('sidebar', { id: 'chat', order: 10, Component: ChatSidebar })
    const off = ctx.events.on('chat:open-dm', ({ uid }) => {   // also removed automatically on dispose
      ctx.host.toggleSidebar('chat')
      openDm(uid)
    })
    return () => off()
  },
})
```

### 8.7 Example: boundary check output

If a skin imports Phaser (`pnpm lint:deps`):

```text
  error skins-are-data-only: src/plugins/skins/default/plugin.ts → ../../node_modules/.pnpm/phaser@4.2.1/node_modules/phaser/src/phaser.js
  error phaser-only-in-canvas-code: src/plugins/skins/default/plugin.ts → ../../node_modules/.pnpm/phaser@4.2.1/node_modules/phaser/src/phaser.js
x 2 dependency violations (2 errors, 0 warnings). 25 modules, 22 dependencies cruised.
```

---

## 9. Complete file change list

| # | File | Action | Step | Approx. lines |
| --- | --- | --- | --- | --- |
| 1 | `package.json` | Modify | 1 | +4 scripts |
| 2 | `pnpm-lock.yaml` | Modify | 1 | generated |
| 3 | `apps/client/package.json` | Modify | 1 | +12 dependencies, +6 scripts |
| 4 | `apps/client/tsconfig.json` | Modify | 1 | +2 |
| 4a | `apps/client/vite.config.ts` | Modify | 1, 3 | ~25 (Tailwind, alias, Phaser D17, Vitest) |
| 4b | `apps/client/tsconfig.node.json` | Add | 1, 3 | ~15 |
| 4c | `apps/client/playwright.config.ts` | Add | 1 | ~25 |
| 4d | `apps/client/e2e/smoke.spec.ts` | Add | 1 | ~12 |
| 4e | `apps/client/.prettierrc.json`, `apps/client/.prettierignore` | Add | 1 | ~10 |
| 4f | `.gitignore` | Modify | 1 | +2 |
| 5 | `apps/client/src/App.tsx` | Delete | 2 | −12 |
| 6 | `apps/client/src/firebase.ts` | Delete | 2 | −26 |
| 7 | `apps/client/src/main.tsx` | Modify | 2, 16 | ~170 |
| 8 | `apps/client/src/index.css` | Modify | 1, 2, 16 | ~20 (layout moves to Tailwind classes) |
| 9 | `apps/client/.dependency-cruiser.cjs` | Add | 3 | ~230 (declarative rules) |
| 10 | `apps/client/eslint.config.js`, `checkignore.json` | Add | 3 | ~35 + ~35 |
| 11 | `apps/client/src/shared/types.ts` | Add | 4 | ~110 |
| 12 | `apps/client/src/shared/assets.ts` | Add | 4 | ~140 |
| 13 | `apps/client/src/shared/helpers.ts` | Add | 4 | ~60 |
| 13a | Unit tests: `shared/assets.test.ts`, `shared/helpers.test.ts`, `kernel/eventBus.test.ts`, `kernel/pluginHost.test.ts`, `engine/world.test.ts`, `engine/interpolation.test.ts`, `engine/pixelAvatar.test.ts` | Add | 4–12 | ~400 total |
| 13b | `apps/client/e2e/demo.spec.ts` | Add | 16 | ~60 |
| 14 | `apps/client/src/kernel/eventBus.ts` | Add | 5 | ~50 |
| 15 | `apps/client/src/kernel/pluginHost.ts` | Add | 6 | ~230 |
| 16 | `apps/client/src/kernel/sdk.ts` | Add | 7 | ~110 |
| 17 | `apps/client/src/engine/world.ts` | Add | 8 | ~120 |
| 18 | `apps/client/src/engine/interpolation.ts` | Add | 9 | ~140 |
| 19 | `apps/client/src/engine/assetLoader.ts` | Add | 10 | ~170 |
| 20 | `apps/client/src/engine/host.ts` | Add | 11 | ~130 (includes `mountPhaser`) |
| 21 | `apps/client/src/engine/input.ts` | Add | 11 | ~70 |
| 22 | `apps/client/src/engine/pixelAvatar.ts` | Add | 12 | ~180 |
| 23 | `apps/client/src/engine/scenes/LobbyScene.ts` | Add | 13 | ~220 |
| 24 | `apps/client/src/engine/kit.ts` | Add | 14 | ~20 |
| 25 | `apps/client/src/plugins/skins/default/plugin.ts` | Add | 15 | ~50 |
| 26 | `apps/client/src/plugins/skins/default/assets/` (3 SVG + 1 PNG) | Add | 15 | resources |
| 27 | `apps/client/src/plugins/skins/dev-night/plugin.ts` | Add (temporary) | 15 | ~45 |
| 28 | `apps/client/src/plugins/skins/dev-night/assets/` (5 SVG) | Add (temporary) | 15 | resources |
| 29 | `docs/PLAN.md` | Modify | 17 | ~4 |
| 30 | `docs/ARCHITECTURE.md` | Modify | 17 | ~30 |
| 31 | `docs/plans/milestone-1-implementation-plan.md` | Add (this file) | — | — |

**Possibly touched again:** `apps/client/vite.config.ts`, only if SVG inlining must be turned off (Step 10, §12).

**Not touched:** `apps/firestore/**`, `firebase.json`, `poc/**`, `apps/client/index.html`, `apps/client/.env.example`.

---

## 10. Verification and definition of done

| Check | Command | Expected |
| --- | --- | --- |
| Typecheck | `corepack pnpm check` | 0 errors in `src/` and in configs, tests, and `e2e/` |
| Production build | `corepack pnpm build` | Succeeds; Phaser is in its own chunk (323 KB gzip measured in Step 1), not the entry chunk; SVG/PNG files appear as hashed assets; no `firebase` code in the bundle |
| Lint and boundaries | `corepack pnpm lint` | ESLint clean; `no dependency violations found` |
| Boundaries catch regressions | Add a bad import, run `corepack pnpm lint:deps`, revert | Fails with the file, the target, and the rule name |
| File layout | `$mc-check file structure` | 0 errors |
| Unit tests | `corepack pnpm test` | All Vitest tests pass in a few seconds |
| End-to-end | `corepack pnpm test:e2e` | Smoke and demo specs pass in Chromium |
| Formatting | `corepack pnpm format:check` | No files reported |
| Manual demo | `corepack pnpm dev` | Every row in §8.1 behaves as described |
| No stray files | `git status` | Only the files in §9 changed |

**Testing approach (D6, revision 6).** Three layers, each cheap:

| Layer | Tool | What it covers | Added in |
| --- | --- | --- | --- |
| Static | dependency-cruiser, ESLint, `mc-check` | Layer and library boundaries, code rules, file layout (Step 3) | Step 3 |
| Unit | Vitest, Node environment, next to the source as `*.test.ts` | Pure logic only: `validateManifest`, `resolveTheme`, helpers, event bus, plugin host (boot, failure isolation, toast rate limit, game launch rules), `step`, motion `update`, `buildAvatarPixels`. No Phaser, no DOM | Steps 4–12, one test file per source file listed in §9 row 13a |
| End-to-end | Playwright, Chromium | The app boots without errors (Step 1); the demo: walk with the keyboard, switch theme with `T`, enter the portal, open and close the mini game, see a toast. Assertions read the React status panel, not canvas pixels | Steps 1 and 16 |

Phaser scenes are not unit-tested: they are covered by the demo spec and the manual checks in §8.1. ARCHITECTURE.md §8 ("skip low-value unit tests") is updated in Step 17 to describe this split.

---

## 11. Decisions that need your approval

| ID | Decision | Recommendation | Alternative |
| --- | --- | --- | --- |
| **D1** | May `shared/` and `kernel/` import **types** from `react`? | **Yes**, type-only, enforced by `verbatimModuleSyntax` and the guard. | A local `ComponentLike` type. |
| **D2** | Where does the Milestone 1 demo live? | **In `main.tsx`**, replaced in 2b. | Start a minimal `plugins/lobby` now. |
| **D3** | Remote movement smoothing | **Chase the latest target**, snapping on big gaps. | Buffered interpolation (~250 ms behind); smoother, adds lag. |
| **D4** | Event list | **Closed list** in `shared/types.ts`. | Declaration merging so plugins add events (Milestone 4). |
| **D5** | Boundary checks | ✅ **dependency-cruiser** for imports, **ESLint** for code rules, **`mc-check` file-structure** for layout (approved in revision 7). | A hand-written guard on the TypeScript compiler API (revision 6); the mc `dependency-boundaries` check (too limited and too slow here, Step 3). |
| **D6** | Tests | ✅ **Vitest unit tests for pure functions; Playwright for the demo** (§10, approved in revision 6). | No unit tests (revision 5). |
| **D7** | Lobby tile size on screen | **32 px**. SVG tiles are rasterised for that size; pixel-art sheets use `filter: 'pixel'`. | 48 px for more detail. |
| **D8** | Plugin failure at boot | **Record in `failed`, skip that plugin, keep booting.** | Stop the app in development. |
| **D9** | Engine | **Phaser**, as proven by the PoC farm; covers SVG, images, sprite sheets, atlases, animations, tweens, cameras, input, and Tiled maps. | Excalibur 1.0 (TypeScript-first, smaller community); PixiJS (rendering only). |
| **D10** | Phaser version | **Phaser 4.2.1** (current; long-term direction). A spike in Step 1 confirms it builds; the PoC farm code is ported in Milestone 4 anyway. | **Phaser 3.90**, exactly what the PoC used; zero surprises now, a major upgrade later. |
| **D11** | Phaser instances | **One per surface** (lobby, each game), as in the PoC: no texture-key collisions; closing a game frees everything. Lobby is paused, not destroyed, while a game runs. | One shared Phaser game with scenes per game; one WebGL context, but games share a texture manager and must namespace carefully. |
| **D12** | What skins may contain | **Data + resource files only**; no Phaser, no React. | Let skins ship Phaser code for custom effects. |
| **D13** | Resource kinds | **`svg`, `image`, `spritesheet`, `atlas`, plus animations from a sheet range or a list of separate images.** | Start with `svg` + `spritesheet` only; add the rest when needed. |
| **D14** | What games may import from `engine/` | **Only `engine/kit.ts`**, plus `phaser` directly. `layout: 'panel'` games may skip Phaser entirely (Gomoku, Starship in the PoC were plain React). | Let games import any engine file. |
| **D15** | Skins in Milestone 1 | **Pull `plugins/skins/default` forward and add a temporary `dev-night`**, to prove resources and switching now. | Keep skins in 2b and use hard-coded demo resources. |
| **D16** | How React and game surfaces connect | **One framework-neutral `mount(container, runtime) → Dispose` contract** for the lobby's stage surface and `layout: 'scene'` games; `kit.mountPhaser()` builds it; React only supplies a `<div>`. `layout: 'panel'` games remain React `View`s (§3.4). | Each game ships a React `View` that starts Phaser itself, as in the PoC (every game author writes React lifecycle code). |
| **D17** | Phaser build | **Alias `phaser` to `dist/phaser-arcade-physics.js`** (no Matter.js): about 312 KB gzip instead of 344 KB, same API (§3.7). | Default full build; simpler config, +32 KB gzip. |
| **D18** | React panels for scene games | **Optional `overlay` (lazy React component) on `layout: 'scene'` games, talking to the scene through a per-game typed `channel`** created by `ui/` and cleared on dispose (§3.6). Milestone 1 defines the types; `ui/` renders overlays in 2b; first real use in Milestone 4. Toasts (`ctx.host.toast`, `runtime.actions.toast`) are part of the same change, rate-limited and labelled with the caller's ID by the kernel. | Scene games draw every panel inside Phaser (as the PoC farm did), or use plain DOM in their container (way 2). Both remain allowed. |
| **D19** | Repository structure | ✅ **Keep the existing pnpm workspace (`apps/client`, `apps/firestore`) and keep plugins as folders inside `apps/client`**, not one workspace package each. A plugin that needs its own library (for example a physics engine for one game) adds it to `apps/client/package.json`, adds a dependency-cruiser rule that allows it only from that plugin's folder (`core-known-packages-only` already keeps it out of the core layers), and loads it through the plugin's lazy `load()`, so it lands only in that plugin's chunk. Revisit when plugins are written outside this repo, need independent versions, or need conflicting versions of a library; then move `shared/` + `kernel/sdk.ts` + `engine/kit.ts` into a `packages/sdk` first. | One workspace package per plugin (`packages/plugin-*`): stronger dependency isolation, but a `package.json`, exports, and tsconfig per plugin, and a risk of two copies of React, Phaser, or zustand. |
| **D20** | Which layer may use which library | ✅ **As in the Step 1 "Library roles" table and the Step 3 rule table**: `zod/mini` in `shared/` and `kernel/`; full `zod`, Tailwind, `clsx`, `lucide-react` only in React code (`ui/`, plugin overlays and panels); `immer` in `kernel/`, `ui/`, plugins; nothing in skins (approved in revision 6). | Allow every library everywhere and rely on review. |

---

## 12. Risks and mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Phaser 4 differs from the PoC's Phaser 3.90 | Port effort, unknown issues | Step 1 spike; D10 offers 3.90 as the fallback. Phaser is used only in `engine/`, the lobby, and game plugins. |
| Phaser bundle size | Slower first load | Measured at 312 KB gzip / 250 KB Brotli for the D17 file, 323 KB gzip as built by Vite (Step 1); loaded with `import()` in its own chunk; in 2b only after sign-in; cached long-term. Checked in the build output (§10). |
| The Arcade-build alias (D17) misbehaves (UMD conversion, missing feature) | Build or runtime error | Step 1 spike checks loader, SVG, sprite sheets, animations, and tweens with the alias; removing the alias falls back to the full build with no other changes. |
| A Matter.js-physics game is wanted later | The Arcade build lacks it | That game can import Matter.js itself inside its own folder, or we drop the alias (+32 KB gzip). |
| Scene games miss data changes because they do not re-render (D16) | Stale teammate list in a game | `GameRuntimeContext` passes changing data as `Readable<T>` with `subscribe()`; scenes subscribe in `create()` and unsubscribe on shutdown, like the PoC farm's room subscription. |
| `mount` throws or leaves something behind | Broken game frame or leaks | `ui/` wraps `mount` in `try`/`catch` with the PoC's "could not open" message; `Dispose` must be idempotent; the demo opens and closes the mini game repeatedly to check. |
| Overlay and scene get out of step (D18) | Panel shows stale coins, or a purchase is lost | The scene stays the owner of game state; the overlay only displays what the scene sends and asks for changes through the channel. Saved state still goes through `openRoom().transact()`. |
| Channel listeners outlive the game | Memory leaks, ghost handlers | One channel per mount, cleared by `ui/` on dispose; scenes unsubscribe on `SHUTDOWN`, overlays in `useEffect` cleanup. |
| Overlay blocks clicks on the canvas | Game unplayable around a panel | Overlay layer passes pointer events through except on its own elements (`ui/` rule 5). |
| A game floods the screen with toasts | Annoying, hides other UI | Kernel rate limit (3 per source per 5 s), 200-character cap, plain text only. |
| Toast text used to inject HTML | XSS | Toasts are plain text; `ui/` renders them as text nodes, never as HTML. |
| SVG blurry on high-DPI screens or when zoomed | Theme looks soft | Rasterised at size × device pixel ratio (capped at 3). Re-rasterising on DPR change is deferred; reload fixes it. |
| Vite inlines small SVGs as `data:` URLs | Phaser may handle them differently | Verified in Step 15; otherwise disable inlining for `.svg` in `vite.config.ts`. |
| A theme is missing items or has a typo | Blank or broken lobby | `validateManifest` at boot (skin goes to `failed`), and per-item fallback to the default skin at render time. |
| Theme switch leaks textures | Memory growth | Every load uses a namespace; the old namespace is unloaded after the swap; checked by switching many times in the demo. |
| Phaser keyboard capture blocks typing in chat | Broken chat input | Global capture off; focus guard in `input.ts`; checked in §8.1. |
| Two WebGL contexts (lobby + game) | Browser limits | At most two at once; every game is destroyed on exit; checked by opening and closing the mini game repeatedly. |
| React StrictMode double mount | Orphan canvas in development | `destroy()` is safe before boot (Step 11). |
| Large game resources (PoC starship: 16 MB) | Slow game open | Resources load only when that game's scene loads; never bundled into JavaScript. Image optimisation is a Milestone 4 task. |
| Shared types or the kit change later | Edits across layers | Checkpoints 4, 7, and 14 settle them early. |
| The boundary check misses an import form | Layer leaks go unnoticed | dependency-cruiser covers static, dynamic, type-only, and re-export imports and resolves the `@/` alias through tsconfig; `import.meta.glob()` is not covered and is checked in review. |
| `verbatimModuleSyntax` breaks existing imports | Typecheck errors | Only `firebase.ts` had mixed imports, and it is deleted in Step 2. |
| Full `zod` grows the entry chunk | Slower first load | `shared/` and `kernel/` use `zod/mini` (D20, enforced by the guard); full `zod` only in lazily loaded React code. |
| Tailwind misses classes written in plugin folders | Unstyled panels | Tailwind 4 scans every source file under `apps/client` automatically; class names must be complete strings (combine them with `clsx`, never build them from pieces). |
| A plugin-only library is imported by other code | Hidden coupling, larger bundles | `core-known-packages-only` keeps unlisted packages out of the core layers, and each plugin-only library gets a rule limiting it to its plugin (D19); `not-to-undeclared-package` fails on packages missing from `package.json`. |
| Playwright needs a matching browser | E2E fails on a new machine or in CI | `npx playwright install chromium` once; Milestone 3 CI installs it in the workflow. |

---

## 13. Out of scope

These belong to later milestones and are **not** part of this plan:

- Firebase Auth, Firestore, RTDB adapters and emulator wiring (Milestone 2a).
- `ui/index.tsx`, `SignInView.tsx`, the real lobby plugin, chat, and the avatar editor (Milestone 2b). This includes rendering game overlays, per-game channels, and the toast area, following the `ui/` rules in Step 7.
- Security rules, emulator tests, CI/CD workflow, Hosting headers (Milestone 3).
- Game plugins (porting the PoC farm, Gomoku, Starship), a final second skin with real art, sound, and extra kit helpers (Milestone 4).
- Theme-supplied avatar sprite sheets (an extension of `LobbyTheme`), Tiled-editor maps, and a `tools/art/` resource pipeline based on the PoC's farm art scripts (later, when needed).
- T3 integration and auto-update (Milestone 5).
