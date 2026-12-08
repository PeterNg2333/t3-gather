# Phaser Engine Kit, Skins, and Game Plugins Cheat Sheet

## Strict Import Boundaries (Enforced by `dependency-cruiser`)

| Plugin Type                      | Allowed Imports                                                                                                        | Forbidden Imports                                                                                                   |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| **Skin (`plugins/skins/<id>/`)** | Local files, `?url` static images (`.svg`, `.png`, `.webp`), `@/kernel/sdk.ts`, `@/shared/*`                           | Any `node_modules/` package, `engine/`, `shared/components/`, `ui/`, `firebase/`, sibling plugins                   |
| **Game (`plugins/games/<id>/`)** | Local files, `@/kernel/sdk.ts`, `@/engine/kit.ts`, `@/shared/*`, `phaser`, `react`, `zod/mini`, `clsx`, `lucide-react` | Internal `engine/*` files outside `engine/kit.ts`, `kernel/*` outside `sdk.ts`, `ui/`, `firebase/`, sibling plugins |

Plugins register automatically at build time through `import.meta.glob('./plugins/**/plugin.ts')` in `apps/client/src/main.tsx`.

## Adding or Editing a Skin (`plugins/skins/<id>/`)

1. Skins are **data and static assets only**.
2. Export a default `SkinPlugin` from `plugin.ts` with `id`, `name`, CSS `tokens`, and `lobby: LobbyTheme`.
3. Missing art slots fall back automatically to the `default` skin without breaking walkability or portals.
4. Keep pixel art consistent with the 32 px base grid (top-down 3/4 view, transparent background except floors):
   - Floor & wall tiles: `32x32`
   - Avatars (`avatar-1`..`avatar-8`): `96x192` sheet (`32x48` frames; rows down/left/right/up)
   - Optional action sheets: `256x320` (4 columns × 5 rows of `64x64`, feet at `y = 58`)
   - Portals: `256x64` (4 frames of `64x64`)
5. **New skin folder rule:** A new folder under `plugins/skins/` must be declared in `checkignore.json` (Tier 3 — ask a maintainer to approve that 1-line addition).

## Adding a Mini-Game (`plugins/games/<id>/`)

Choose one layout in `plugin.ts`:

- **`layout: 'panel'` (simplest for UI/card/board/quiz games):**
  - Provide a lazy React `View` component receiving `GameRuntimeContext`.
  - Requires zero Phaser code.
- **`layout: 'scene'` (for 2D canvas games like `qq-farm`):**
  - Provide `load()` returning `{ mount }` built with `mountPhaser()` from `@/engine/kit.ts`.
  - Add an optional lazy React `overlay` component that talks to the Phaser scene over `channel`.
  - Load sprites via `AssetLoader` with a unique namespace (`game:<id>`), and clean up all listeners on dispose.

**New game folder rule:** Declare the new folder under `apps/client/src/plugins/games/` in `checkignore.json` (maintainer reviews that 1-line addition).
