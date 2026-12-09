# Custom artwork and character actions

## Uploads

Open Settings → People → Edit profile to replace your appearance with a PNG, WebP, JPEG, or SVG image. The replacement becomes a personal appearance package in Gallery. Select a built-in avatar in Edit profile to use a preset. Open **Scene artwork** at the southern Art workshop to change office objects. The editor rejects occupied cells, walls, entrances, and spawn points. **Restore original** removes an object replacement. **Remove** disables an added object. My Base manages personal furniture and backgrounds.

Single-image appearances store a PNG or WebP payload up to 256 KiB. The client converts JPEG and SVG files to PNG at their original dimensions. SVG sources must fit 2 MiB. Their maximum dimensions are 2048 × 2048 pixels and 8 MiB decoded. The client uses the same image for idle and walk in four directions. The left direction mirrors the right direction. Edit profile stores action sheets and mounts in the asset library. Scene artwork also uses this library. These assets use eight account slots and a 32,768-character limit per slot. See [Game systems](game-systems.md) for the action pattern and object quotas.

Personal appearances live in `personalAppearances/{uid}`. The member profile selects one with `appearanceRef`. On sign-in, the client copies an older Replace image into this package store when no package exists. The patch needs a readable PNG, WebP, or JPEG and skips profiles with an action sheet or selected appearance. It checks the original profile before activation and does not overwrite a newer package. If migration fails, the older image remains readable. The client keeps old `avatar.assetId` and `avatar.customImageUrl` fields for rollback. New single-image uploads write only the package store. Action sheets and mounts still use `assetLibraries/{uid}`. Shared scene overrides live in `sceneObjects` and keep their geometry and interactions.

Deploy the updated Firestore and RTDB rules with the client. Older rules reject the new image and action payloads. Internal game IDs and existing saves stay compatible.

## Declare interactions in code

Objects use the existing `LobbyObject.interaction` declaration. For example:

```ts
{
  id: 'product-desk-0', asset: 'desk-pc', x: 2, y: 3, w: 2, h: 2,
  solid: true,
  interaction: {
    kind: 'seat', label: 'Product desk', facing: 'up', action: 'working',
  },
}
```

Clicking an interactive object walks to an accessible approach tile before triggering it. `seat` holds its action until movement or another interaction. `reaction` can show text and a timed action, for example `action: 'watering', durationMs: 2500`. `game` opens its registered game. The default office has working desks/chairs, a sofa, reading objects and plants. Walls and windows remain scenery.

The optional `LobbyTheme.avatarActions` maps avatar preset IDs to action definitions:

```ts
avatarActions: {
  'avatar-1': {
    working: { scaleY: 0.86, offsetY: 4, sway: 0.7, periodMs: 180 },
  },
  'avatar-2': {
    working: { visual: { animation: 'avatar-2-working' } },
  },
}
```

An animation reference must be registered in the skin's existing asset manifest. Static image references also work. Without a preset-specific definition, the renderer uses `default`, then the built-in action catalog. The eight built-in outfits generate cached idle, walk, interact, farm and celebrate sheets from the existing artwork. Players may upload a matching 256×320 action sheet through Edit profile, or skip it and use procedural pose effects. The profile includes a copyable English Nano Banana prompt; image generation occurs outside Gather.

RTDB position samples carry an optional action ID while stationary. Action transitions publish even when the position is unchanged. Other players resolve that ID through the same skin and avatar preset. Movement clears it, timed reactions expire, and leaving removes the position through the existing presence lifecycle. Action identifiers use lowercase letters, digits and hyphens, up to 32 characters. The UI accepts fixed-pattern action sheets; it does not provide a frame-by-frame animation editor.
