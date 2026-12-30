# Farm scene artwork

The supplied Farm, Pasture and Workshop screenshots define the style and composition. The generated artwork does not copy their labels, controls or branding.

## Provenance

Each accepted image has a sibling `.generation.json` file. It records the prompt, actual reference hashes, route, processing and output hash.

Pasture uses `gemini-3.1-flash-image` through the existing UCloud gateway. Farm, Workshop, animals and tools use Google Gemini website image generation.

The website does not expose its exact backend model version. Those manifests record the observed website mode.

Raw images and local preparation scripts stay in ignored folders. Credentials and raw provider responses do not belong in production assets.

## Backgrounds

All backgrounds use1280×720 logical coordinates.

| Asset                 | Composition                                                                    | Interaction placement                                                                                     |
| --------------------- | ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| `farm-scene-v2.webp`  | Central grass clearing, upper-right barn, lower-right pond and left-side paths | The application draws plots and crops. Building targets follow the scenery.                               |
| `pasture-scene.webp`  | Separate dirt and grass paddocks, two animal houses and a central stone path   | Cow near(350,435); cat near(930,435). Separate sprites represent animals and live state.                  |
| `workshop-scene.webp` | Wooden interior with three distinct physical stations and a clear bottom floor | Cream near(380,585); jam near(655,440); bouquets near(975,570). These selectors share one production job. |

Use the delivered image to place targets. Do not assume that a generator followed every requested coordinate.

## Animal sprites

`actor-cow.webp` and `actor-cat.webp` contain separate full-body animals. Both use384×384 transparent canvases.

Their manifests describe extraction and alpha correction against the source magenta matte. Inspect their edges on light and dark backgrounds before replacing them.

## Tool illustrations

The nine `tool-*.webp` icons come from one generated3×3 atlas. They represent water, shovel, harvest, seeds, market, workshop, friends, home and decorations.

Each icon uses a256×256 transparent canvas. Its manifest records the atlas hash, cell position and FFmpeg filter.

Bind each illustration to its existing action. Do not use a tool icon to imply an unsupported feature.

## Windmill layers

`decoration-windmill-tower.webp` and `decoration-windmill-sails.webp` come from `decoration-windmill.webp`. The Farm draws them as two layers so that the sails can turn.

A local image script copied one sail four times and repainted the tower behind the sails. It did not use an image generator. The decoration list still uses the original image.

If you replace the windmill image, replace both layers. Then update the sail position in `farm-canvas.css`.

## Replacement checks

Inspect full-size backgrounds before acceptance. Reject interface bands, duplicate objects, clipped sprites and incompatible perspectives.

Inspect extracted icons on light and dark backgrounds. Confirm transparent edges and readable silhouettes.

Update the corresponding generation manifest after replacing an asset. Keep rejected output outside production assets.
