# Classic Seer battle art and UI

All seven species in the current demo use AI-redrawn Seer character designs. The previous red panda, owl, otter, generic mushroom, and geometric sprout are no longer used by the game. Character identity comes from the reference illustrations below. English interface labels include the original Chinese character names.

## Character references

| Character | Seer number | Reference | Production sprite |
| --- | --- | --- | --- |
| Xiao Huo Hou (小火猴) | 7 | [Character reference](https://wiki.biligame.com/seer/%E5%B0%8F%E7%81%AB%E7%8C%B4) | [Idle](../../web/src/games/starship/assets/fire-monkey-idle.webp) |
| Lie Huo Hou (烈火猴) | 8 | [Character reference](https://wiki.biligame.com/seer/%E7%83%88%E7%81%AB%E7%8C%B4) | [Idle](../../web/src/games/starship/assets/flame-monkey-idle.webp) |
| Lie Yan Xing Xing (烈焰猩猩) | 9 | [Character reference](https://wiki.biligame.com/seer/%E7%83%88%E7%84%B0%E7%8C%A9%E7%8C%A9) | [Idle](../../web/src/games/starship/assets/blazing-ape-idle.webp) |
| Pippi (皮皮) | 10 | [Character reference](https://wiki.biligame.com/seer/%E7%9A%AE%E7%9A%AE) | [Idle](../../web/src/games/starship/assets/pippi-idle.webp) |
| Xiao Dou Ya (小豆芽) | 27 | [Character reference](https://wiki.biligame.com/seer/%E5%B0%8F%E8%B1%86%E8%8A%BD) | [Idle](../../web/src/games/starship/assets/bean-sprout-idle.webp) |
| Bei Er (贝尔) | 30 | [Character reference](https://wiki.biligame.com/seer/%E8%B4%9D%E5%B0%94) | [Idle](../../web/src/games/starship/assets/bel-idle.webp) |
| Mo Gu Guai (蘑菇怪) | 47 | [Character reference](https://wiki.biligame.com/seer/%E8%98%91%E8%8F%87%E6%80%AA) | [Idle](../../web/src/games/starship/assets/mushroom-boss-idle.webp) |

Each character has four sprite files: idle, alternate idle, attack, and hit. [art.json](../../web/src/games/starship/content/art.json) controls filenames, facing direction, displayed height, and idle timing. The shared renderer combines pose changes with lunge, recoil, faint, and capsule effects. These are newly assembled animation timings, not a verified frame-for-frame restoration of the original game.

The original reference images are kept under `output/starship-art/references/` for inspection and generation input. They are not imported as playable sprites. Generated transparent PNG sheets are under `output/starship-art/generated/`; final WebP frames are in `web/src/games/starship/assets/`. The earlier Pippi PNG sheet remains in the production asset folder.

## Classic interface

The [classic battle screenshot](https://m.baike.com/wikiid/6352655562071697548) and [nostalgic boss-battle video thumbnail](https://www.bilibili.com/video/BV1it411N7r3/) informed the blue metal frame, corner portrait panels, orange/blue health bars, left battle log, central four-slot move grid, and right command pad. The source pages do not establish the exact capture year of these images.

Fight opens the moves, Capture opens the existing capture action and unlock requirements, Items shows capsule inventory, Squad shows the team, and Run leaves the encounter. Lead selection remains available between battles. The map, squad, practice selectors, and field guide share the blue interface. At small widths, the log moves below the controls while the moves and command pad remain visible together.

[arenas.json](../../web/src/games/starship/content/arenas.json) assigns the new flat forest and ocean backgrounds. The visual target is the simple early browser-game presentation. These backgrounds are new illustrations for the named locations, not a pixel-perfect restoration of the original maps.

## Generation and costs

Generation uses the existing OpenCode-configured OpenRouter image gateway, with `x-ai/grok-imagine-image-2.0`, 1K, low quality, and one output per request. Six reference-guided character atlases cost **US$0.05 each**; the two environment images cost **US$0.04 each**. This update totals **US$0.38**. Pippi was generated in the earlier update for US$0.05.

[art-jobs.json](art-jobs.json) records the exact prompts and input reference paths for this update. To generate selected jobs from the repository root:

```powershell
node scripts/starship/generate-art.mjs fire-monkey flame-monkey
node scripts/starship/prepare-art.mjs
```

The generation script skips completed jobs and does not retry failed requests. Inspect the gateway usage ledger before repeating a request after a connection failure. Credentials remain in the existing environment or private key file. The preparation script removes the magenta matte, finds the clear gap between atlas rows, aligns foot baselines, and emits four transparent WebP frames per character.

## Data and validation boundary

The original prototype starter IDs are migrated to Xiao Huo Hou and Lie Huo Hou when a save loads, preserving XP, levels, clears, capsule counts, catch progress, and paused battles. The fire evolution chain uses the documented Lv.14 and Lv.36 thresholds. Both are documented in the [Xiao Huo Hou reference](https://wiki.biligame.com/seer/%E5%B0%8F%E7%81%AB%E7%8C%B4).

The combat catalog now uses the original seven species and 42 original move records, including power, PP, accuracy, priority, learnsets and effect parameters. See [Original Seer combat data](SEER-COMBAT-DATA.md) for sources, calculations, save migration, and evidence boundaries. Daily progression and the requested two-defeat capture unlock are explicit T3 campaign rules. White Planet and Cassius remain a future destination.

Validation covers the production build, legacy save and paused-battle migration, both fire evolution thresholds, every species' four asset references, two-win capture, boss unlock, ocean practice, command panels, pause/resume, and responsive layouts.

## Earlier Pippi generation prompt

> Use the supplied reference as the exact character identity: Pippi (??) from the original Seer (???) browser game. Faithfully redraw THIS character for a 2D battle sprite animation, not a new creature. Preserve the pale pink round low body, two enormous very long arching floppy ears with dark burgundy drooping tips, coral pink cheeks, small glossy oval black eyes, bright cyan-blue beak, stubby pink feet and small round tail. Keep the original proportions: the ear arches rise more than a body-height above the small body, their tips hang low at the sides. No redesign, no extra accessories. Flat 2009 Flash-game cel shading, restrained pink highlights, crisp smooth shapes, no thick black outline, no 3D, no painterly texture.
>
> Create EXACTLY FOUR full-body animation keyframes on a precise 2 by 2 grid. All frames show the same Pippi facing LEFT in a gentle three-quarter battle view, consistent character scale and proportions. Each frame fits wholly inside its quadrant with at least 40 pixels of empty padding around every ear and foot. Use the same ground baseline and body center within each quadrant. Top left: neutral idle, eyes open, both ears raised in their familiar arches. Top right: breathing idle, a tiny body dip, ears swaying a little lower and outward, eyes open. Bottom left: attack, leaning and reaching to the LEFT, ears sweeping backward to the right, energetic determined expression, feet pushing forward. Bottom right: hit reaction, slight recoil to the right, eyes squeezed shut, ears curling inward, cheeks and blue beak still visible. Four readable poses, never multiple characters inside a cell.
>
> Entire background must be perfectly uniform pure chroma-key green RGB(0,255,0), including the center gutters. No green on the character. No shadows on the background, no scenery, no glow, no motion trails, no text, no labels, no grid lines, no border, no watermark. This is a usable sprite atlas, not a presentation page.
