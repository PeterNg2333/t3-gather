# Original Seer combat data

The playable catalog contains 36 original numbered species and 189 original moves. Species, moves, boss encounters, campaign pacing and AI-redrawn art are separate data files. No prototype move remains in the catalog.

## Sources and version boundary

Retrieved 2026-12-04 JST. [seer-monsters.json](sources/seer-monsters.json) and [seer-moves.json](sources/seer-moves.json) pin complete records for the selected forms and moves. They originate from currently reachable Taomee client configuration, including the [SeerAPI extraction mirror](https://github.com/SeerAPI/config-sources). These are **not an archived 2011 client build**. Original numbers, IDs and dated guides are used to exclude later forms, awakening, soulmarks and fifth moves. A current record alone does not prove that a field never changed.

Pinned [nature](sources/seer-natures.xml) and [type](sources/seer-types.xml) tables come from extracted Flash configuration. [seer-move-effects.json](sources/seer-move-effects.json) records imported effect descriptors. [manifest.json](sources/manifest.json) identifies provenance, scope and hashes. Dated encounter reports remain separate; [the boss audit](SEER-LEGACY-BOSSES-XP.md) identifies applied values and unresolved mechanics.

## Data layout

| Content file | Responsibility |
| --- | --- |
| `creatures.json` | Original number/name, type, six base stats, complete form-specific learnset, growth, EV yield, catch rate, evolution and source |
| `moves.json` | Original ID/name, category, power, PP, accuracy, priority, critical rate, always-hit flag and normalized effects |
| `bosses.json` | Dated encounter level/HP, four equipped moves, rules, nullable battle XP, rewards and evidence limits |
| `world.json` | Original locations, custom ten-stage routes, prerequisites, practice squad, supplies and imported matchups |
| `natures.json` | 25 original nature multipliers |
| `art.json`, `arenas.json` | Sprite poses, facing, scale, timing and background mapping |

The importer maps original numbers to stable IDs and fails on unsupported effects. Generic combat handlers execute the effects; bosses declare rule fields rather than separate scripted battle functions. Adding a species requires its pinned record and moves, normalized catalog entry, art mapping and world/reward reference. A genuinely new effect needs a handler and validation.

## Calculations and effects

HP is `floor((2 * base + IV + EV / 4) * level / 100 + level + 10)`. Other stats use `floor(((2 * base + IV + EV / 4) * level / 100 + 5) * nature)`. Shared IV is 0-31, individual EV caps are 255 and total EV is 510, with level capped at 100. The [January 2010 stat guide](https://news.4399.com/seer/jingyanxinde/201001-20-63697.html) and [August numeric guide](https://news.4399.com/seer/jingyanxinde/201008-23-75987.html) support these calculations.

Damage uses level-scaled power and attack/defense ratio, same-type bonus 1.5, matchup, integer roll 217-255 and critical multiplier 2, following the [2010 formula guide](https://news.7k7k.com/content/20100827/13700.html). Stages range from -6 to +6; move priority precedes speed, with randomized ties. Critical hits ignore adverse attacking and favorable defending stages. Exact historical rounding is not server-verified.

Ground/Dark uses Seer dual-type coefficients rather than multiplying Pokemon coefficients. Normally two coefficients are averaged, both super-effective coefficients produce 4, and a zero coefficient uses one-quarter of their sum. Dual-versus-dual averages the resulting two defensive coefficients. See the [2011 explanation](https://news.7k7k.com/content/20110517/86710.html) and [2012 detailed treatment](https://news.7k7k.com/content/20120717/500724.html); the latter is supporting later documentation, not a 2011 server capture.

Supported effects include stages, recoil, poison/burn/frostbite/paralysis/sleep/fear, rest, multi-hit, Punishment, healing, shields, conditional/consecutive power, boost/weakening removal, critical chance, one-hit knockout, charge, safeguard, damage absorption, evasion, temporary type swap/copy, sacrifice with teammate boosts, recurring fixed damage and boost transfer. Original codes/arguments stay pinned. Original Chinese labels display alongside English translations where available. Infinite boss PP leaves the original move PP unchanged.

Durations and multi-hit counts use uniform selection within supported ranges. Poison/burn/frostbite resolve at round end; fire rejects burn and ice rejects frostbite. These duration distributions and resolution details are local interpretations, not recovered server logic.

## Experience and evolution

Growth type 3 is cumulative `floor(1.2 * L^3 - 15 * L^2 + 100 * L - 140)`, bounded below by zero. Type 4 is `floor(1.25 * L^3)` and type 5 is `L^3`, with level 1 starting at zero. Per-level XP is the threshold difference. The [2010 XP table](https://news.4399.com/seer/jingyanxinde/201010-23-79358.html) supplies independent samples. Battle awards, task XP and growth thresholds are distinct.

Evolution preserves genes and training. Playable chains include the fire starter, Xiao Mo Gu and included boss essence lines through Kaci / Kaxiu / Cassius. Pippi, Bei Er and some wild forms expose their next original number/level without a playable next-form asset. Unavailable evolutions are not replaced with invented forms. Fusion remains outside this update.

Two defeats followed by guaranteed weakened-target capture is the user's T3 campaign rule. Raw catch rates remain pinned; zero blocks capture. Bosses award original items, a creature or an essence. [The boss audit](SEER-LEGACY-BOSSES-XP.md) specifies claims, incubation, edition choices, unresolved XP and incomplete mechanics.

## Import and validation

```powershell
node scripts/starship/import-canonical-data.mjs
corepack pnpm test
corepack pnpm build
```

Save version 4 accepts versions 1-3 under the existing key. The UI backs up each applicable old schema before migration. Canonical checks compare imported records and independent examples; game tests cover complete boss fights, effects, PP, progression, capture, evolution, reward idempotence, medicine, switching and reload. Historical gaps remain documented even when local tests pass.