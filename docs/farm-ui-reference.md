# Farm UI reference and layout contract

This design follows the three user-supplied QQ screenshots inspected on 2026-12-08 JST. It describes Gather's existing Farm, Pasture and Workshop features; it does not add production slots or new gameplay.

## Reference observations

| Reference                                                                       | Visible composition                                                                                                                                                     | Gather implication                                                                                                         |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Pasture, attachment ending `3d59f025-b3e5-4abb-8c1e-f5736407f774.png`, 547×365  | Fenced animal yards fill the scene. Small account information sits upper left; actions sit along the bottom. Animals and buildings carry the interaction.               | Use a complete illustrated pasture with clickable animal art. Show care details only after selecting an animal.            |
| Farm, attachment ending `15c96184-193f-48e8-bd85-e09814a0b541.png`, 588×340     | Crops dominate the center and left, with the farmhouse above and to the right and water below it. A compact account board and bottom icon rail leave the scene visible. | Keep plots, buildings and pond as the primary surface. Leave the farmhouse roof and its stock badge clear of HUD controls. |
| Workshop, attachment ending `0f0f0cfe-ede3-4525-9675-f5fc5a1fd85c.png`, 291×173 | An illustrated isometric interior contains physical work stations. It is not a recipe-card dashboard.                                                                   | Place Gather's three existing recipe interactions on illustrated stations. One shared batch remains the production limit.  |

The reference attachments remain local user inputs. Do not copy them into published assets. Generated Gather art should match their composition and visual weight without reproducing logos, labels or the exact scene.

## Canvas and safe area

- Keep one 1280×720 logical canvas for scene art, actor positions, HUD and bottom rail. Fit it with the existing `farmCanvasLayout`; do not stretch or crop it.
- Keep the existing Gather landscape frame and Preview safe bottom border. The Farm must not reintroduce the chat bar.
- At a 900×500 Preview source, Farm content measures approximately 644×362: logical scale ≈0.503. Context panels reverse this scale to preserve readable text.
- HUD and bottom rail together should cover at most roughly 12–15% of the scene. With a compact context panel open, target at least 70% of the scene still unobscured. Avoid permanent side dashboards.

## Accepted 1280×720 anchors

These anchors match the accepted backgrounds and current controls. Use the generated filenames from the asset manifest.

| Element           | Logical bounds or foot point                                                   | Notes                                                                                                                                        |
| ----------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Account board     | upper-left HUD, width limited to850                                            | Level, XP and compact wallet only. Keep long visiting names ellipsized with the complete accessible name.                                    |
| Scene navigation  | centered short rail, bottom20                                                  | Show Back and the other production scenes. Compact Farm tool targets measure86×86 logical pixels.                                            |
| Main play area    | x≈24–1256, y≈108–604                                                           | Art and clickable objects occupy this region. No always-visible instructional prose.                                                         |
| Bottom tool rail  | existing centered rail: desktop width570, bottom18; compact width850, bottom12 | Preserve the existing logical scaling. Compact 86px buttons become approximately43px displayed targets.                                      |
| Farm plots        | existing `fieldLayout` bounds                                                  | Preserve crop and pointer geometry; move background framing or decorative art instead of placing UI over plots.                              |
| Farmhouse/Barn    | upper-right world region below navigation                                      | Keep its roof and count badge outside HUD hit targets. Verify after inspecting the new farm background.                                      |
| Pasture cow       | button anchor(350,490), image180×150                                           | Use generated cow art and a transparent interaction target. Click opens current adopt/feed/collect context.                                  |
| Pasture cat       | button anchor(930,490), image130×130                                           | Use generated cat art. Click opens current adopt/pet context.                                                                                |
| Workshop stations | foot points≈(380,585), (655,440), (975,570)                                    | Bind cream, jam and bouquet interactions to the actual machine/product art. These are recipe selectors, not independent simultaneous queues. |
| Workshop upgrade  | recipe context when its required Workshop level is missing                     | Show the existing level/cost requirement on selection.                                                                                       |

Transparent sprites supply animals. Backgrounds supply scenery, fences and Workshop machines. CSS positions these images and adds focus or hover feedback.

## Context interaction

Selecting a cow, cat or recipe station opens one small context panel near that object. Counter-scale the panel so translated text remains readable while keeping it in the plugin's React tree. Compute the object's displayed bounds and clamp the panel inside the displayed Farm canvas with an8px margin; do not clamp against the full browser height, which includes Preview's reserved border.

For compact Preview, target 260×208 displayed pixels, with a short heading, no more than two status/ingredient lines and one primary action. Use a short disabled reason instead of a permanent help paragraph. Put secondary actions such as selling stock behind a small inventory control or a contextual secondary action. Desktop may use up to 320×260. A longer optional detail view can scroll internally while retaining its close control.

Clicking elsewhere closes the context. Escape closes it and returns focus to the selected object. Keep current accessible names and disabled-state behavior. Showing a ready/missing-feed icon above the actor is useful; showing full care cards over the scene is not.

## Implementation boundaries

- `farm-production.css` places generated backgrounds and transparent animals. Do not replace those scenes with emoji or CSS buildings.
- `FarmPastureView` provides one interaction per animal and a separate milk-storage control. Care controls appear only in the selected context.
- `FarmWorkshopView` uses three physical stations and one shared job. Keep recipes out of permanent dashboard columns.
- Context bodies scroll internally. Keep the heading and close control visible; preserve16px displayed body text.
- The HUD and wallet stay on one row. Compact large balances and retain exact values in accessible labels and tooltips.
- Visitors can inspect production scenes without owner actions. Preserve stock limits, level requirements and the single-job limit.

## Acceptance checks

1. Inspect all three generated backgrounds and each used atlas crop before wiring them. Confirm there are no baked-in labels, duplicate actors or opaque atlas rectangles.
2. At1280×720 logical size, verify scene art remains primary, the farmhouse roof/badge stay clear, and stations/animals match the background's perspective.
3. At900×500 actual Preview, verify full scene containment, readable unscaled context text, reachable close controls and bottom rail, and no hit target extending into the reserved black border.
4. Repeat with Traditional Chinese, an80-character visiting name and maximum currency values. No horizontal overflow, wrapped HUD row over the world, or clipped action label is acceptable.
5. Verify existing operations through their object interactions: cow adoption/feed/milk, cat interaction, workshop upgrade/start/collect/sell, and return to Farm. Preserve the single-batch limit and existing economic rules.

The accepted Workshop image contains three physical stations at logical foot points approximately(380,585), (655,440) and(975,570), corresponding to cream, jam and bouquets. These locations were measured from the delivered image rather than retaining the provisional generation coordinates. The account board stays upper-left; the three scene-navigation controls form a short bottom rail. These are three recipe selectors sharing one production job.

This contract records reference inspection and layout decisions. Runtime verification results belong in the behavior verification document.
