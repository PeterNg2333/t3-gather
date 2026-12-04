# T3 Gather mini-games plan

## Scope

T3 Gather has two game entries in the desktop window and in T3 Preview. Starship is a turn-based creature adventure with a selectable star map. Farm is a timed growing and harvesting game with visits to coworkers' farms. Each game has its own save data and progression. The games can share player identity and the desktop shell.

Starship uses verified names and documented numeric stats from the 2009–2011 Seer web game in the playable catalog, with White Planet (懷特星) and Cassius (卡修斯) as the campaign endpoint. Creature art should faithfully depict the named Seer characters through AI redraws guided by visual references. All seven species currently present in the demo now have reference-guided AI redraws: Xiao Huo Hou, Lie Huo Hou, Lie Yan Xing Xing, Pippi, Xiao Dou Ya, Mo Gu Guai, and Bei Er. The battle interface follows the classic blue frame, corner portrait and health bars, four move slots, battle log, and command pad layout. Forest and ocean scenes use newly generated flat illustrations. The ten-stage progression and daily clear limit are T3 settings. [Historical references](HISTORICAL-REFERENCES.md) documents the sources and editions for the original names and values. The Farm design includes QQ Farm's owner harvest and stealing from friends.

## Starship progression

The current implementation's original species/move snapshots, combat calculations, and validation are documented in [Original Seer combat data](SEER-COMBAT-DATA.md). The playable seven-species catalog has 42 original learnable moves and 25 nature modifiers. Every imported numeric field is traceable to its pinned source record. Encounter levels now follow the documented wild ranges, rather than increasing the same wild species beyond its historical range across the ten T3 stages.

1. Open the star map and choose any unlocked planet. Each planet shows its 10 campaign stages, the next available stage, and its final boss.
2. Clear up to one new campaign stage per player per JST calendar day across all planets. A loss leaves the slot available. Cleared areas remain open for catching and training, and missed days leave progress at the last cleared stage.
3. Stage 10 is the main boss. World progression is granted on the first win. The stage reward can include a creature egg or another unique reward. Unlock conditions refer to completed stages or defeated bosses.
4. Each planet's prerequisites are defined in its content record. The map supports multiple unlocked planets at the same time, so the player can choose where to use the day's first clear. The campaign leads to the stage 10 challenge on White Planet.

All planets use the same turn rules. Planet data changes which creatures appear, their levels, and the encounters available. The desktop window shows the selected planet and next stage. The player opens the map, chooses a stage, and plays a short encounter that can be resumed after closing the window. The game calendar drives daily progress independently of T3 agent usage.

## Starship data model

Author the content in versioned JSON files under a future `web/src/games/starship/content/` directory. Keep one record per entity and use stable English IDs for references. Display labels and assets can change independently of IDs.

For each historical name or numeric value used in the catalog, record the source, publication date, and associated game edition or update where known. If sources disagree, choose the intended release for that encounter explicitly. For example, guides list 雷伊 on 赫爾卡星 at level 55 in December 2009 and level 70 in September 2011. Keep unverified historical fields open and label any value chosen for T3 balancing as a design value.

| Record | What the designer sets |
| --- | --- |
| World | Content version, available planet IDs, type matchup table, XP curves, and shared rules such as four equipped moves per creature. |
| Planet | Verified display name, T3 map asset, unlock requirements, and ten ordered stage IDs. No planet-specific battle rules are needed. |
| Stage | Planet ID, position, encounter IDs, clear condition, and first-clear rewards. Catching or defeating a wild encounter can clear a wild stage. Trainer and boss stages require a win. Stage 10 points to the planet boss. |
| Wild encounter | Eligible species, level ranges, encounter weights, and location. The species supplies the capture difficulty. A single species may appear at different levels in different locations. |
| Creature species | One or two types, six base stats, XP curve, move learnset, capture difficulty, and an evolution target with its requirement. The six stats are HP, physical attack, physical defense, special attack, special defense, and speed. |
| Creature art | Sprite files for idle, alternate idle, attack, and hit poses, source-facing direction, and idle timing. `content/art.json` maps these to each species' portrait key independently of combat stats. |
| Move | Type, physical or special attack or status category, power, accuracy, PP, priority, and effects selected from the combat engine's supported set. |
| Boss encounter | Species ID, display name, encounter level and stats for the selected release, equipped moves, AI move priorities, and first-win reward. The reward may point to an egg for an earlier form rather than the battled form. |
| Fusion recipe | Required same-world species or forms, any materials, and the resulting egg or species. Recipes have their own records so adding a recipe does not require a new battle rule. |
| Player save | World ID, cleared stages, day of the most recent first clear, creature instances, squad, inventory, pending eggs, and any paused encounter. A creature instance stores its species, level, XP, and equipped moves. |

The shared battle engine resolves speed and move priority, damage with the matching attack and defense stats, type effectiveness, PP, and supported effects. A wild battle offers a capsule action. Remaining HP and capture difficulty determine the catch chance when the player uses one. Winning battles grants XP, leveling grants the species' scheduled moves, and an eligible creature can evolve. Planet unlocks are resolved from the same saved clear records, regardless of which available planet the player chooses first.

For example, to add a wild creature to stage 3, an author adds a species with its stats and learnset, then adds its ID, a level range, and a weight to stage 3's encounter table. To replace the stage 10 boss, the author changes the encounter record to refer to another species and equips its moves. Both edits use the existing battle and progression rules. Adding a new kind of move effect, such as reflecting damage, is an engine change.

Validate that stage counts and ordering are correct, the final stage points to a boss, unlock prerequisites can be met, and all referenced species, moves, rewards, and recipes exist in the same world. A future training game can have a different catalog and rules. Battles, capture rewards, and fusion inputs are validated against the active world. Save rewards and stage clears together so a retry or second window cannot award a first clear twice.

## Farm

- **Plant and grow.** The owner buys seeds and plants them in a plot. A crop record defines its growth duration, yield, sale value, and farm level requirement. Each planted batch records when it was planted and what remains. Maturity is calculated from the planting time so growth continues while the window is closed.
- **Harvest.** The owner returns after maturity, harvests the remaining crop, and can sell it to buy seeds or expand the farm.
- **Steal.** A player visits a friend's farm and can actually take an eligible portion of a ripe batch. That amount is added to the visitor's inventory and removed from what the owner can harvest. Harvest and steal are competing actions on the same crop, with the shared game service updating yield and inventory together. The exact steal allowance and crop timings are product settings. Historical sources establish the actions, and the reference file records which quantities still need evidence.

The desktop window shows the next crop to mature and opens either the player's plots or the friends list. Farm owns its crop records, inventory, and friend-visit rules. It shares the Gather shell with Starship.

## Delivery order after design approval

1. Design one complete planet with ten stages, one final boss, wild encounters, one evolution line, and one fusion recipe. Check that editing a record gives a different encounter or boss through the same gameplay path.
2. Add the star map and verify that the player can choose among unlocked planets. Verify daily progression across planets, revisiting old stages, the stage 10 unlock, save and resume, and same-world battle and fusion.
3. Design the first crops and the friend visit. Verify that crops ripen while the app is closed and that two players can harvest and steal from one batch without duplicating produce.
4. Verify both games through the existing desktop window and T3 Preview entry points, including the small-window layout and returning from work to the saved encounter or ripe crop.
