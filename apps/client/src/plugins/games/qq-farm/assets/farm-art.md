# Farm scene artwork

## Gemini crop expansion (2026-12-07 JST)

Cherry tomato, eggplant, cosmos and marigold each have seedling, growing, mature and harvest sprites. These 16 assets were generated using `gemini-3.1-flash-image` through the existing UCloud gateway, then extracted as transparent WebP sprites. The original backgrounds below retain their earlier provenance.

Horticultural references used to distinguish the plants and their stages:

- [RHS: growing tomatoes](https://www.rhs.org.uk/vegetables/tomatoes/grow-your-own)
- [RHS: growing aubergines](https://www.rhs.org.uk/vegetables/aubergines/grow-your-own)
- [RHS: cosmos](https://www.rhs.org.uk/plants/cosmos)
- [RHS: marigold flower and foliage reference](https://www.rhs.org.uk/plants/151627/tagetes-erecta/details)

The generation prompt and returned model are recorded in [gemini-generation.json](gemini-generation.json). The observed output was an eight-column atlas; the extraction selects intact plants and removes the matte and grid. The marigold seedling was generated separately so the earliest stage has no flowers. Each runtime sprite is 184 × 248 pixels with a shared baseline. Stage timing, unlock levels, seed prices, yields and XP remain game-balance settings in `model/crops.catalog.ts`, not horticultural timing estimates. Harvests use the dedicated produce/bouquet image and each crop's effect color. Existing inventories are filled with zero counts for newly introduced crop IDs when loaded.

From `apps/client`, `node scripts/generate-farm-art.mjs` requests an atlas; `FARM_IMAGE_PROVIDER=ucloud` selects the gateway used here, and `FARM_IMAGE_JOB=marigold-seedling` selects the extra seedling. Generation requires the existing gateway credential and refuses to overwrite a generated image. `node scripts/prepare-farm-art.mjs` extracts the saved images with FFmpeg. Raw responses remain in ignored `.state/farm-gemini/`; only runtime sprites and non-secret generation metadata are committed.

## Original backgrounds

Created with the built-in `image_gen` tool. These backgrounds contain no farmland: every visible soil plot is rendered from live game state. The farmhouse is the clickable barn entrance. Final runtime assets are WebP encodings of the generated PNGs; the soil sprite retains its transparent background.

- [Square meadow](farm-meadow-square.webp)
- [Landscape meadow](farm-meadow-wide.webp)
- [Flat soil surface](soil-surface.webp)

## Square meadow prompt

Use case: stylized-concept. Asset type: production background artwork for a playable nostalgic isometric social farming game, landscape and square viewport. Create a polished hand-painted 2D casual farming-game environment, in the spirit of late-2000s cheerful illustrated browser farm games. Camera is elevated isometric, looking down at the ground with NO sky or horizon. Composition: a huge uninterrupted flat grassy clearing fills the LEFT and CENTRAL 78 percent of the image, from 15% to 90% height; the grass is finely textured and softly variegated vivid spring green, subtle scattered tiny grass strokes only. This open clearing will have live interactive farm tiles composited on it in code, so it MUST have NO soil plots, NO planting beds, NO grid, NO mounds, NO crops, NO rectangular patches or tile divisions. The rightmost 22 percent is scenery: a small turquoise pond in the lower right corner, rounded grey stones edging it, reeds, water lilies, bright water glints; a winding cream footpath and rustic white wooden fence along far right; upper right small cozy red-roof farmhouse tucked behind a few leafy trees, with tiny flowerbeds and baskets beside it. Minimal foliage clipped by far-left edge and upper-left edge. Warm sunshine from upper left, soft grounding shadows, crisp lovingly painted outlines, rich tactile painterly texture, charming game illustration, readable at small size, natural consistent isometric perspective. NOT a UI screenshot, no buttons, labels, characters, writing, logos or watermark. Artwork should occupy the whole square canvas. The central open lawn dominates the composition and remains nearly flat and uniform green for seamless integration of real interactive plots. No vignette or frame.

## Landscape meadow prompt

Reference: the generated square meadow, used as the edit target.

Recompose this game environment as a WIDE 16:9 LANDSCAPE background. Maintain the same polished nostalgic hand-painted isometric farming-game art, vibrant finely textured spring-green lawn. A large flat EMPTY lawn must fill the left and central 75% from top to bottom, no fields or crops or grids. Tuck the cozy small farmhouse into the FAR UPPER RIGHT, and the small turquoise lily pond into the FAR LOWER RIGHT, connected by the far-right fence and path. House and pond should be much smaller than the open lawn, all important scenery restricted to rightmost 25% so live interactive plots can fill central and left regions. Minimal foliage clipped at far corners. Elevated isometric view, no horizon, no sky, no text, no UI, no soil plots anywhere. WIDE landscape composition, not square. Preserve the detailed painterly texture and lovely soft sunlight.

## Soil surface prompt

Use case: stylized-concept. Production sprite for a polished cheerful hand-painted isometric farming game. One single FLAT cultivated dark brown soil plot, in an exact isometric diamond silhouette with width TWICE its height, vertices at north/east/south/west. The soil's TOP SURFACE ONLY, level with surrounding grass, no visible sidewalls, no thickness, no extruded block, no floating island, no pedestal, no cast shadow. Rich fine crumbly soil texture, about six softly rounded parallel planting furrows following one diagonal axis. A very fine irregular fringe of vivid spring-green grass blades along the diamond perimeter blends this soil surface with a matching lawn background. View straight down isometrically like a classic social farming game. Warm sunshine top-left, charming detailed painted texture with crisp edges. No plants, seeds, rocks, tools, signs or text. Transparent outside the flat diamond, including all corners. The entire diamond fits centered with small equal transparent padding. Aspect ratio 2:1 width to height. A flat surface embedded in ground, NOT a raised tile.
