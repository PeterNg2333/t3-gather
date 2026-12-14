# Custom artwork and character actions

## Uploads

Open Settings → People → Edit profile to replace your appearance with a PNG, WebP, JPEG, or SVG image, or with a 4 × 5 action sheet. The replacement becomes a personal appearance package in Gallery. Select a built-in avatar in Edit profile to use a preset. Open **Scene artwork** at the southern Art workshop to change office objects. The editor rejects occupied cells, walls, entrances, and spawn points. **Restore original** removes an object replacement. **Remove** disables an added object. My Base manages personal furniture and backgrounds.

Single-image appearances store a PNG or WebP payload up to 256 KiB. The client converts JPEG and SVG files to PNG at their original dimensions. SVG sources must fit 2 MiB. Their maximum dimensions are 2048 × 2048 pixels and 8 MiB decoded. The client uses the same image for idle and walk in four directions. The left direction mirrors the right direction. Edit profile can also publish a 256 × 320 action sheet directly as a personal appearance package. Mounts and scene artwork still use the asset library. These assets use eight account slots and a 32,768-character limit per slot. See [Game systems](game-systems.md) for the action pattern and object quotas.

Personal appearances live in `personalAppearances/{uid}`. The member profile selects one with `appearanceRef`. On sign-in, the client copies each readable older avatar image and action sheet into `personalAppearances/{uid}/imports`. Gallery shows both originals beside any newer personal package. The client selects the old action sheet, or the old image when no action sheet exists, only if the member has no appearance selection. It keeps an existing Studio or other selection. The action sheet uses the same package playback path as new appearances. The migration checks that the old profile did not change before it writes. If an image cannot be read or converted, the old appearance remains usable and Gallery reports the problem. Old `avatar.assetId`, `avatar.actionAssetId`, and `avatar.customImageUrl` fields remain for rollback. New single-image uploads write only the package store. Mounts and scene artwork still use `assetLibraries/{uid}`. Shared scene overrides live in `sceneObjects` and keep their geometry and interactions.

Deploy the updated Firestore and RTDB rules with the client. Older rules reject the new image and action payloads. Internal game IDs and existing saves stay compatible.

## Character size

Open Settings → Profile and move **Character size** to set your character height. The range is 0.5 to 3 tiles. The client reads the size in this order:

1. The saved Profile size.
2. The height that the member set in Creator for the current personal package.
3. 1.5 tiles.

The office measures the visible pixels of the Stand frames. Transparent edges do not count. No pose can be wider or taller than 3 tiles. Thus a character with a wide pose can be shorter than the selected size.

The Profile size lives in `members/{uid}.appearanceHeightTiles`. The Creator height lives in `displayHeightTiles` of the stored package. If a member has no Profile size, the client saves the Creator height as the Profile size. This occurs at sign-in and after a change of appearance. The client does not save a Creator height of 1.5, because that is the Creator default. It also ignores the height of converted images and uploads from **Replace appearance**, because no member set it. The Creator height slider changes the saved size only if you move it and apply the appearance.

To decrease the maximum, change only `APPEARANCE_SIZE`. The client limits larger saved values before it draws. Do not decrease the maximum in the Firestore rules, the package schema, or the Creator draft check, because saved data can contain a larger value.

Keep `appearanceHeightTiles` in the Firestore rules, also if you remove the slider. Rules that do not accept the field reject each profile update of a member who saved a size. This includes the update at sign-in.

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
