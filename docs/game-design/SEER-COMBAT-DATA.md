# Original Seer combat data

The current seven-species catalog uses original Seer species records and 42 original learnable move records. Numerical content is stored in JSON, separately from sprite art and campaign pacing. No prototype move remains in the playable catalog.

## Sources and edition

Retrieved on 2026-12-04 JST:

- [Taomee client species data](https://seerh5.61.com/resource/config/xml/monsters.json): species numbers, six base stats, complete form-specific learnsets, growth type, experience yield, EV yield, catch-rate field, and evolution requirements. The seven relevant records are pinned in [seer-monsters.json](sources/seer-monsters.json).
- [Taomee client move data](https://seerh5.61.com/resource/config/xml/moves.json): move IDs, original names, type, category, power, maximum PP, accuracy, priority, always-hit flag, effect codes and parameters. The relevant records are pinned in [seer-moves.json](sources/seer-moves.json).
- [Extracted Flash nature data](https://github.com/SeerAPI/config-sources/blob/main/flash/config.xml.NatureXMLInfo.xml) and [type relations](https://github.com/SeerAPI/config-sources/blob/main/flash/config.xml.TypeXMLInfo.xml): pinned in [seer-natures.xml](sources/seer-natures.xml) and [seer-types.xml](sources/seer-types.xml). Only the six types used by this catalog's species or moves are imported into the battle matchup table.
- [BWIKI species catalog](https://wiki.biligame.com/seer/%E7%B2%BE%E7%81%B5:7): cross-checks the original forms and their move effects. Each playable species carries its own source URL.
- [January 2010 stat guide](https://news.4399.com/seer/jingyanxinde/201001-20-63697.html) and [August 2010 numeric guide](https://news.4399.com/seer/jingyanxinde/201008-23-75987.html): level, IV, EV and nature formulas.
- [August 2010 battle formulas](https://news.7k7k.com/content/20100827/13700.html): level-scaled attack/defense ratio, 1.5 same-type bonus, type effectiveness, random integer 217–255, and doubled critical damage.
- [October 2010 XP table](https://news.4399.com/seer/jingyanxinde/201010-23-79358.html): independent per-level examples for growth curves. Six representative levels of both curves are regression checked.
- [Original move-effect research](https://www.bilibili.com/opus/400563261508874448): Punishment uses the opponent's corresponding attack and defense boosts, adding 20 power per positive stage.
- [Status-effect research](https://www.bilibili.com/read/cv4943131/): poison/burn percentage damage, burn damage penalty, sleep waking on an attack, classic fire-type burn immunity, and finite status durations. The engine uses classic end-of-round status resolution. Later Seer releases have changed some resolution timing; this is not an import of the modern status engine.
- [December 2009 encounter listing](https://news.4399.com/seer/jingyanxinde/200912-26-59738.html): Pippi Lv.1–2, Xiao Dou Ya Lv.11–12, Mo Gu Guai Lv.10, Bei Er Lv.5–6. The campaign now uses these ranges instead of invented Lv.3–10 Pippi and low-level Xiao Dou Ya.

The client snapshots were retrieved from currently reachable endpoints; they are not claimed to be an archived 2011 client build. The catalog only imports the original numbered forms and their original move IDs. Later transformations, awakening upgrades, soulmarks, fifth moves, equipment bonuses and modern replacement forms are excluded.

## Species base stats

Order: HP / attack / defense / special attack / special defense / speed.

| Number | Species | Original name | Base stats |
| --- | --- | --- | --- |
| 7 | Xiao Huo Hou | 小火猴 | 44 / 58 / 44 / 58 / 44 / 61 |
| 8 | Lie Huo Hou | 烈火猴 | 64 / 78 / 52 / 78 / 52 / 81 |
| 9 | Lie Yan Xing Xing | 烈焰猩猩 | 76 / 104 / 71 / 104 / 71 / 108 |
| 10 | Pippi | 皮皮 | 40 / 55 / 30 / 30 / 30 / 60 |
| 27 | Xiao Dou Ya | 小豆芽 | 50 / 75 / 35 / 70 / 30 / 40 |
| 30 | Bei Er | 贝尔 | 44 / 48 / 65 / 50 / 64 / 43 |
| 47 | Mo Gu Guai | 蘑菇怪 | 90 / 85 / 90 / 85 / 95 / 60 |

For example, Xiao Huo Hou has Scratch (抓, power 40, PP 35) at Lv.1, Leer (瞪眼, PP 30, defense -1) at Lv.3, Ember (火花, power 40, PP 25, 10% burn) at Lv.7, and Provoke (挑拨, PP 20, accuracy -1) at Lv.9. It has no prototype nonlethal move. Sonic Punch (音速拳, power 45, PP 30, priority +1) starts at Lv.14 on Lie Huo Hou.

## Calculations and effects

HP is `floor((2 * base + IV + EV / 4) * level / 100 + level + 10)`. The other five stats are `floor(((2 * base + IV + EV / 4) * level / 100 + 5) * nature)`. A creature has one shared IV from 0 to 31, one of the 25 original natures, and six EV values. Defeated species supply their original EV yields; each EV is capped at 255 and the total at 510. Level is capped at 100.

Damage uses the documented level-scaled ratio formula rather than adding move power to an attack/defense difference. Physical and special moves use their matching stats. Stage changes range from -6 to +6. Priority is resolved before speed, and equal-speed ties are randomized. Accuracy weakening, always-hit moves, random damage, critical hits, type resistance, and ground's zero effectiveness against flying are applied.

Implemented effect codes: self/opponent stat stages (4/5), recoil (6), paralysis (10), poison (11), burn (12), sleep (16), one-turn rest (20), multiple hits (31), Punishment (35), healing (43), and one-attack shield (46). The importer fails on an unknown code instead of silently dropping it. Move names retain original Chinese labels alongside English translations.

Growth type 3 uses cumulative `floor(1.2 * level^3 - 15 * level^2 + 100 * level - 140)`, bounded below by zero. Type 4 uses `floor(1.25 * level^3)`, with level 1 starting at zero. XP between levels is the difference between cumulative thresholds. The old fixed 30-XP level and repeat-battle reduction have been removed. Battle XP currently derives from the original `YieldingExp` field as `floor(yield * defeatedLevel / 7)`; this award transformation has not been verified against a historical Seer server response. Capture grants no battle XP. The original species yield fields and growth thresholds are independently traceable to their sources.

## Explicit campaign rules and remaining evidence boundaries

The requested ten-stage/day progression and two-defeat capture unlock remain T3 campaign rules. After two defeats, damaging a living, catchable wild target enables a guaranteed capsule capture. The invented species-specific 30%/35% HP cutoffs have been removed. This rule does not claim to reproduce the original server's capsule probability; raw original `CatchRate` values are preserved in the species records, and a zero rate blocks capture.

Mo Gu Guai uses its verified species stats and four original Lv.10 moves. A historical boss encounter can have extra HP and other encounter overrides beyond species stats; exact 2009 boss overrides have not been established here and no invented multiplier is applied. The exact original status-duration distribution, multi-hit probability distribution, and low-level rounding order have not been server-verified. The local engine uses uniform selection within the documented ranges, integer final damage, and the documented classic effects. These limits must not be described as a fully verified server recreation.

Pippi, Xiao Dou Ya and Bei Er expose their real next-form levels and numbers in the field guide. Their next forms are not yet playable in this seven-species art catalog. The supported fire chain evolves at Lv.14 and Lv.36, preserving IV, nature, EVs, XP and equipped moves.

## Save migration and validation

Save version 2 retains the existing local-storage key. Before migrating, the UI backs up a version-1 save under `t3-gather.starship.v1.before-original-data`. Migration keeps roster IDs, levels, clears, daily state, defeat counters and capsules, maps the older starter IDs, preserves the fraction of XP progress, and converts a paused fighter's HP ratio to the original stat calculation. Old prototype battle moves are replaced with legal learned moves and full original PP. Missing legacy IV/nature/EV fields receive explicit zero-IV, Hardy, zero-EV values. New encounters and catches retain their generated original-range IV and nature.

Run from the repository root:

```powershell
node scripts/starship/import-canonical-data.mjs
node --experimental-strip-types scripts/starship/check-canonical-game.mjs
npm.cmd run build
```

The checks compare every base stat, learnset, power, PP, accuracy and priority with the pinned client records, then exercise independent numeric examples, effect behavior, legal loadouts, PP exhaustion, XP growth, level/EV caps, boss unlock, two-win capture, evolution, immutable battle turns and save migration. Browser checks cover displayed original moves, a real defense reduction, PP consumption, pause/resume, loadout selection, capture, save reload, the field guide, and narrow layouts.
