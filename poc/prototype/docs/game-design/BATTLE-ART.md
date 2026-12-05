# Classic Seer battle art and UI

The 36-species catalog uses AI-redrawn original Seer character designs, including all ten playable bosses and their included reward forms. Production sprites are generated redraws, not copied reference illustrations. Pose timing and environments are new illustrations targeting early Flash presentation; they are not frame-for-frame or pixel-perfect restoration.

## References and assets

Each species identifies its original catalog number and BWIKI source. [art-jobs.json](art-jobs.json) records prompts, downloaded reference paths and generation settings. Reference images remain under ignored `output/starship-art/references/`; generated atlases remain under `output/starship-art/generated/`. Only prepared frames in `web/src/games/starship/assets/` are imported into the game.

Each character has idle, alternate idle, attack and hit poses. [art.json](../../web/src/games/starship/content/art.json) maps filenames, facing, display height and idle timing. Shared rendering combines these poses with lunges, recoil, fainting, capsule effects and alternating idle frames. The expanded jobs use strict magenta keying so Rios and Hu Li Ya retain their pink bodies. Xiao Mo Gu's earlier job uses its recorded black matte.

This expansion adds 28 four-pose character atlases (112 frames): Steeltooth Shark, Hu Li Ya, Rios, Sola, Helas, Akexiya, Mi La Mei, Tiyas, Rey, Nage, Naqilu, Nadolei, Leige, Leidunta, Renado, Shadow Orb, Yunas, Kaci, Kaxiu, Cassius, Li Ya Yu, Bi Bi Mouse, Mao Mao, Jier, Luke, Ding Ge, Kaka and Bo Gu. The previous eight include Xiao Mo Gu and the original fire starter chain, Pippi, Xiao Dou Ya, Bei Er and Mo Gu Guai.

Seven new arenas cover volcano, cloud, Cecilia ice, Herka, Twin Alpha/Beta rock, Byron ship and White Planet chocolate. Together with forest and ocean, [arenas.json](../../web/src/games/starship/content/arenas.json) maps nine terrain styles across ten planets. Readiness rematches render the original boss location's arena, not White Planet scenery.

## Interface and animation

The [classic battle screenshot](https://m.baike.com/wikiid/6352655562071697548) and [nostalgic battle video](https://www.bilibili.com/video/BV1it411N7r3/) informed the blue metal frame, corner portraits, orange/blue HP bars, left log, central four-move grid and right command pad. Their exact capture years are not established by those pages.

Fight selects original moves with real power and PP. Capture exposes the two-defeat unlock. Items consumes HP/PP medicine and an opponent turn. Squad switches among six combatants and handles forced replacement. Run leaves the encounter. Temporary type changes appear in the HP panels. The SPT board opens any boss with a temporary trained squad; campaign rewards remain separate from practice.

At narrow widths, the log moves below the controls and the squad uses a scrollable two-column list. Reduced-motion mode suppresses idle/lunge effects. The molecular converter exposes laboratory collection, three incubation slots, the 24-hour timer and hatching.

## Generation and cost

The existing OpenCode-configured OpenRouter gateway generated the assets with `x-ai/grok-imagine-image-2.0`, 1K, low quality and one image per request. This boss expansion used 28 reference-guided atlases at US$0.05 and seven arenas at US$0.04, totaling US$1.68. Earlier art jobs are separate: Pippi US$0.05, six character atlases plus two arenas US$0.38, and Xiao Mo Gu US$0.05.

```powershell
node scripts/starship/generate-art.mjs cassius kaci
node scripts/starship/prepare-art.mjs cassius kaci
```

Generation skips completed jobs and does not automatically retry failures. Check the gateway usage ledger before rerunning after a disconnected response. Credentials stay in existing private configuration. The preparation script removes the recorded matte, locates the atlas row gap, aligns foot baselines and emits transparent WebP poses.

## Validation and limits

All ten boss entries have been opened in the real renderer with four legal moves, expected HP, loaded character images and their mapped arena. Browser checks cover medicine, switching, 390px battle/map overflow and the converter flow; complete victories and persistence are also exercised by game tests. Evidence is kept under ignored `output/playwright/seer-*`.

See [combat data](SEER-COMBAT-DATA.md) for the 36-species / 189-move source boundary and [the boss audit](SEER-LEGACY-BOSSES-XP.md) for incomplete original mechanics and unresolved XP. Animation resemblance does not establish numerical or historical server accuracy.