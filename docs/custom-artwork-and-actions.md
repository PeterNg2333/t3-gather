# Custom artwork and character actions

## Uploads

Open People → Edit profile to upload an SVG or PNG avatar. **Use preset** restores a built-in avatar. Open **Scene artwork** to replace an existing object's picture or add a decoration, plant, seat or computer. New objects use grid coordinates and footprints; occupied cells, walls, entrances and spawn points are rejected. **Restore original** removes a replacement and **Remove** disables an added object.

Uploads accept up to 2 MB. SVGs must contain self-contained static shapes: scripts, embedded images, stylesheets, animation and external references are rejected. The browser rasterizes both formats to a PNG no larger than 512 pixels and reduces the size further when necessary. The stored data URL is limited to 196,608 characters. Raw SVG is never sent to other players. Transparency is preserved.

Avatars live in the existing authenticated member profile. Shared scene overrides live in `sceneObjects`, scoped to the current skin, and are watched by all signed-in teammates. This avoids introducing a Storage service. The scene editor supports up to 64 active overrides per skin; disabled records no longer consume the query limit. Existing geometry, collisions and interactions survive artwork replacement. New objects use declared interaction templates. The shared office is collaborative: every allowed teammate can restore or remove its custom artwork.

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

An animation reference must be registered in the skin's existing asset manifest. Static image references also work. Without a preset-specific definition, the renderer uses `default`, then the built-in action catalog. Uploaded still images use the preset's procedural action settings; a declared action visual can replace the still image while that action is active. Uploading a picture does not generate a sprite animation.

RTDB position samples carry an optional action ID while stationary. Action transitions publish even when the position is unchanged. Other players resolve that ID through the same skin and avatar preset. Movement clears it, timed reactions expire, and leaving removes the position through the existing presence lifecycle. Action identifiers use lowercase letters, digits and hyphens, up to 32 characters. No action editor is exposed in the UI.
