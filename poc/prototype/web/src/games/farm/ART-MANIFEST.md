# Farm art

OpenCode generated the farm resources through the project's existing gateway workflow using `x-ai/grok-imagine-image-2.0`. The four generation prompts are preserved in [art-jobs.json](art-jobs.json). The art uses an original countryside scene, isometric tilled-earth tiles and crop growth stages inspired by early social browser farms.

## Production resources

All final WebP files live in `assets/`, are declared in `assets.ts` and are loaded by the Phaser farm scene.

| Resource | Files | Size | Transparency |
| --- | --- | --- | --- |
| Countryside | `farm-background.webp` | 1408 × 792 | Opaque |
| Isometric plot | `farm-plot.webp` | 320 × 234 | Alpha |
| Radish stages | `radish-{seedling,growing,mature}.webp` | 192 × 256 | Alpha |
| Carrot stages | `carrot-{seedling,growing,mature}.webp` | 192 × 256 | Alpha |
| Sunflower stages | `sunflower-{seedling,growing,mature}.webp` | 192 × 256 | Alpha |
| Coin | `coin.webp` | 80 × 84 | Alpha |
| Basket | `basket.webp` | 80 × 88 | Alpha |

The source sheets use a magenta production matte. Processing removes the matte, decontaminates antialiased edges, finds empty row gutters and slices the sprites into shared bottom-aligned frames. Final images are resized for their UI display sizes. `growthStage()` derives the display stage from the existing planting and maturity timestamps.

## Generation and processing

Run commands from the repository root. Generation requires the existing locally configured gateway credential. FFmpeg and FFprobe are required for processing.

```powershell
node scripts/farm-generate-art.mjs farm-background farm-plot farm-crops farm-icons
node scripts/farm-prepare-art.mjs
Get-ChildItem web/src/games/farm/assets/*.webp | ForEach-Object { node scripts/farm-check-art.mjs $_.FullName }
```

Generation skips completed jobs and refuses to overwrite an image that has no corresponding metadata. Original generated images, prompts, reported costs and source metadata remain in ignored `output/farm-art/generated/`. The preparation command writes contact sheets and a dimensions report into ignored `output/farm-art/processed/`.
