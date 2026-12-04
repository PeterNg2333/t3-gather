# Playable classic Seer bosses and experience

Updated 2026-12-04 JST. The target is the original 2009-2011 web game, with the June 2011 launch profile explicitly selected for Cassius. Ten bosses are playable in the campaign and the immediate SPT practice board. This is a local reconstruction from surviving client records and dated guides, not an original server build.

## Implemented encounters

Runtime profiles are in [bosses.json](../../web/src/games/starship/content/bosses.json). Species stats, encounter HP, battle XP and task XP are independent fields.

| Planet | Boss | Level | HP | Battle XP | First reward |
| --- | --- | --- | --- | --- | --- |
| Cross Star / 克洛斯星 | Mo Gu Guai / 蘑菇怪 | 10 | 100 | 160 | Lv.1 Xiao Mo Gu; separate novice task grants 3,000 stored XP |
| Ocean Star / 海洋星 | Steeltooth Shark / 钢牙鲨 | 25 | 200 | 421 | Black Crystal Mineral, exchangeable for the Black Warrior suit collection item |
| Volcano Star / 火山星 | Rios / 里奥斯 | 35 | 350 | 565 | Hu Li Ya essence through laboratory collection |
| Cloud Star / 云霄星 | Tiyas / 提亚斯 | 45 | 500 | 745 | Mi La Mei essence |
| Cecilia Star / 塞西利亚星 | Akexiya / 阿克希亚 | 65 | 1,000 | 1,207 | Sola essence |
| Herka Star / 赫尔卡星 | Rey / 雷伊 | 70 | 2,000 | Unconfirmed | Rey essence |
| Twin Alpha / 双子阿尔法星 | Nadolei / 纳多雷 | 70 | 1,400 | 1,280 | Nage essence |
| Twin Beta / 双子贝塔星 | Renado / 雷纳多 | 75 | 1,500 | 1,372 | Leige essence |
| Byron / 拜伦号 | Yunas / 尤纳斯 | 70 | 2,800 | 1,300 | Shadow Orb essence |
| White Planet / 怀特星 | Cassius / 卡修斯 | 70 | 10,000 | Unconfirmed | Kaci essence |

The [2009 XP table](https://news.4399.com/seer/saiergonglue/200911-20-48156.html) supplies the eight numeric awards. Its Rey entry is level 60 and cannot be assigned to this level-70 encounter. Missing awards are `null`; the battle log explicitly reports unconfirmed XP, while essence and campaign progression still work. No XP value is invented.

HP 100/200/350/500/2,000/1,500 comes from two [Taiwan player reports](https://www.i-gamer.net/bbs/?Page=2&id=2678), dated 2011-02-28 and 2011-03-15. These are contemporary reports, not captured Mainland server records. The [early novice guide](https://news.4399.com/seer/jingyanxinde/200911-23-48529.html) supports Akexiya's 1,000 HP and healing. The [SPT guide published 2010-04-07](https://news.4399.com/seer/seertuijiangonglue/sptgonglue/200911-20-48154.html) supplies Nadolei's 1,400 HP, Yunas's 2,800 HP and Renado's low-HP behavior. Publication dates are distinguished from date-like URL paths.

## Combat behavior

- Bosses equip four original legal moves. Power, category, PP, accuracy, priority and effect parameters come from pinned client records.
- Akexiya restores full HP when surviving below 100 HP, including after ongoing damage. Renado gains special attack +3 once below one-quarter HP and has guaranteed critical attacks while enraged.
- Nadolei opens with Attribute Swap; the two combat types exchange for five rounds and are shown in the HUD.
- Rey acts first at normal move priority, has infinite PP, and paralyzes physical attackers on contact, following the [July 2011 guide](https://news.7k7k.com/content/20110720/92955.html). No unsupported opening attack multiplier is added.
- Yunas's Dark Gate has infinite PP. Damage stops at 1 HP; Rios's original Phantom (#10100) must finish it. Its shadow barrier blocks ordinary physical and special damage, while condition damage bypasses it, following the [2010 guide](https://news.7k7k.com/content/2010/0416/43589.html). Piercing Water Gun (#10323) is configured to break the barrier, but its original users are not yet in the playable catalog. The supplied squad can use the documented poison/burn route and Phantom finish instead.
- Six combatants can switch during battle. A voluntary switch gives the enemy a turn; replacement after fainting is free. HP, PP and conditions remain, while temporary boosts clear on switching out. Medicine consumes a turn. Paused-party state survives reload.

Non-HP boss stats use the original species stat formula and generated original-range IV/nature. Historical boss-only stat overrides and AI probabilities have not been recovered. The AI selects among useful legal moves; it is local behavior, not verified original server AI.

## Cassius: June 2011 launch

The selected [2011-06-14 account](https://news.7k7k.com/content/20110614/89232.html) describes 10,000 HP, initial physical attack +2, unlimited PP, acting first and reduced non-guaranteed accuracy. The profile uses these values with ordinary-priority first action and incoming accuracy multiplied by 0.7. Its four original move IDs are 11927 / 11925 / 20982 / 20639. Boost removal, evasion, fear chance and the quantum move's 30% chance of 50 fixed damage for three rounds execute through generic move effects. Reapplying fixed damage refreshes that effect instead of creating unlimited stacks.

The guide says most effects are ineffective without enumerating them. The current profile implements condition immunity and one-hit-knockout immunity while permitting stat weakening and boost removal. That boundary is an interpretation, not a recovered server effect table.

The account mentions an additional state below 5,000 HP without defining its numeric rules. **That phase is not implemented.** Battle XP is also unresolved. The [November 2011 approximately-5,000-HP account](https://news.7k7k.com/content/20111109/103709.html) remains separate evidence. The [March 2012 retest](https://news.4399.com/seer/jingyanxinde/201203-21-149350.html) reports changed strength and is excluded. The [June 2011 story task's 10,000 XP](https://news.7k7k.com/content/20110610/88987.html) is not battle XP and is not silently awarded.

## Collection and training

Xiao Mo Gu (#46) is granted once at level 1 and evolves into ordinary owned Mo Gu Guai (#47) at level 20. Its claim survives evolution and replay. Saves with an older mushroom-boss clear receive the missing creature once. Backfill uses legacy zero-IV, Hardy, zero-EV values; new rewards use generated genetics. The separate 3,000 stored-XP task claim is never inferred from battle XP. Stored XP can be assigned between battles, retaining unused overflow at level 100.

Essences use three converter slots, a persisted 24-hour timer and a level-1 hatch. The [2010 converter guide](https://news.7k7k.com/content/2010/0415/42245.html) and [2011 timing clarification](https://news.7k7k.com/content/20110517/86719.html) support the duration. Reward and hatch claims are idempotent. The original Rios drop probability is unknown; the game uses the documented [laboratory collection alternative](https://zhidao.baidu.com/question/124912104.html?qbl=relate_question_4), combining collection and incubation in one action. No random drop rate is invented. The Black Warrior suit is a collection flag, not a rendered costume or combat bonus.

Ordinary battle XP uses `floor(YieldingExp * defeatedLevel / 7)`. Surviving client yields conflict with dated reports for Rey, Renado and Yunas. Boss profiles therefore use explicit dated awards. Other wild yields are current-client-derived and not independently verified 2011 awards. Level thresholds use original growth types 3, 4 and 5; battle XP, stored task XP and growth thresholds are distinct.

## Campaign boundaries

[world.json](../../web/src/games/starship/content/world.json) defines ten planets with ten stages each, prerequisites, levels, practice squad, supplies and encounters. The original location list supplies wild levels. White Planet's first nine stages are explicitly T3 readiness rematches at earlier bosses' original locations; the final stage is Cassius. They are not presented as White Planet wild encounters.

One first clear per JST day, two wild defeats before guaranteed weakened-target capture, free between-battle resupply and the practice board are T3 mini-game rules. Normal supplies are 20 HP potions and 10 PP potions; medicine restores up to 100 HP or 10 PP per equipped move. The supply economy and PP-item formulation are not claimed as exact historical shop rules. Practice supplies a temporary level-100 squad and separate progress. Coding time and unattended battles do not grant creatures.

The catalog has 36 original numbered forms and 189 original moves. AI redrawing uses original references; production imports generated poses rather than reference illustrations. [Combat data](SEER-COMBAT-DATA.md) and [battle art](BATTLE-ART.md) describe those boundaries.

## Persistence and validation

Save version 4 accepts versions 1-3 under the existing key. Missing essence, supply and team fields are initialized. Previous migration preserves roster, levels, HP ratio, daily clears and reward claims. Version-3 raw saves are backed up once under `t3-gather.starship.v1.before-boss-expansion`.

`corepack pnpm test` includes ten complete boss victories at configured HP without editing enemy HP or fighters, canonical records, daily progression, capture, threshold mechanics, accuracy/immunity, team switching, medicine, migration, 24-hour hatch boundaries, three-slot capacity, repeat claims and mineral exchange. Passing simulation establishes local playability, not historical server equivalence. Browser QA exercises the actual renderer separately from Firebase authentication; artifacts remain under ignored `output/playwright/`.

Final validation: 29 test entries, eight pinned-source hashes, production TypeScript/Vite build and whitespace checks passed. Browser QA opened all ten bosses, checked four move slots and HP, used medicine and voluntary/forced squad replacement, checked 390px overflow, won Steeltooth Shark and Rios, exchanged the mineral, and advanced the isolated browser clock by 24 hours to hatch Lv.1 Hu Li Ya. The Yunas check confirmed Earthquake caused zero damage and poison caused 350. Firebase authentication is outside this game change. Hosting delivery is checked separately at release time against the committed release manifest.
