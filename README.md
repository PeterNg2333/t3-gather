<div align="center">

# T3 Gather

**Our team's cozy 2D pixel office, social farm, arena, and personal hangout world.**

**English** | [繁體中文](README.zh-TW.md) | [Technical README](TECH_README.md)

<br />

<img src="apps/client/src/plugins/games/qq-farm/assets/farm-meadow-wide.webp" alt="T3 Gather Farm Meadow" width="100%" />

</div>

---

## Welcome to the World

Step into a shared 2D pixel office where teammates walk around, chat, throw fireballs and snowballs, decorate personal rooms, and farm together between coding sprints.

<div align="center">
<table>
  <tr>
    <td align="center" width="25%">
      <img src="apps/client/src/plugins/skins/default/assets/coffee-counter.png" alt="Office Coffee Counter" height="72" /><br />
      <b>2D Pixel Office</b><br />
      <sub>Walk, sit at desks, swap themes</sub>
    </td>
    <td align="center" width="25%">
      <img src="apps/client/src/plugins/games/qq-farm/assets/sunflower-mature.webp" alt="Farm Sunflower" height="72" /><br />
      <b>Shared Team Farm</b><br />
      <sub>Plant, harvest, fish &amp; craft</sub>
    </td>
    <td align="center" width="25%">
      <img src="apps/client/src/plugins/games/qq-farm/assets/dog-awake.webp" alt="Farm Guard Dog" height="72" /><br />
      <b>Social Play &amp; Dogs</b><br />
      <sub>Visit friends, help or raid!</sub>
    </td>
    <td align="center" width="25%">
      <img src="apps/client/src/plugins/skins/default/assets/aquarium.png" alt="Office Aquarium" height="72" /><br />
      <b>My Base &amp; Art</b><br />
      <sub>Decorate &amp; upload custom art</sub>
    </td>
  </tr>
</table>
</div>

---

## What You Can Do

### 🏢 Live 2D Office & Southern Arena

- Walk around the office, sit at desks, interact with props, and see teammates live.
- Switch office themes anytime (**Default**, **Dev Night**, and **Pokémon**).
- Step into the **Southern Arena**, set your HP (`10–500`), and duel teammates with **Fire**, **Water**, and **Snow** projectiles!

<div align="center">
  <img src="apps/client/src/plugins/skins/default/assets/desk-pc.png" alt="Desk" height="56" />&nbsp;&nbsp;
  <img src="apps/client/src/plugins/skins/default/assets/sofa.png" alt="Sofa" height="56" />&nbsp;&nbsp;
  <img src="apps/client/src/plugins/skins/default/assets/ping-pong.png" alt="Ping Pong" height="64" />&nbsp;&nbsp;
  <img src="apps/client/src/plugins/skins/pokemon/assets/pikachu.svg" alt="Pokemon Theme" height="56" />&nbsp;&nbsp;
  <img src="apps/client/src/plugins/skins/pokemon/assets/pokeball.svg" alt="Pokeball Portal" height="48" />
</div>

### 🌻 Shared Team Farm (`qq-farm`)

- Grow crops and flowers (radishes, strawberries, sunflowers, daisies, tulips, cosmos, lavender, and more) in a shared multiplayer farm.
- Unlock **cows, cats, processing workshops, and pond fishing** as you level up.
- Visit teammates' farms to water and help—or sneak a harvest while dodging their **Shiba** or **Spotted Guard Dog**!
- Link your local T3 app to turn real active coding time into **T3 Vouchers** (`100/hr`, up to `1,200/day`) for fast fertilizers and upgrades.

<div align="center">
  <img src="apps/client/src/plugins/games/qq-farm/assets/strawberry-mature.webp" alt="Strawberry" height="64" />&nbsp;
  <img src="apps/client/src/plugins/games/qq-farm/assets/daisy-harvest.webp" alt="Daisy" height="64" />&nbsp;
  <img src="apps/client/src/plugins/games/qq-farm/assets/tulip-harvest.webp" alt="Tulip" height="64" />&nbsp;
  <img src="apps/client/src/plugins/games/qq-farm/assets/lavender-harvest.webp" alt="Lavender" height="64" />&nbsp;
  <img src="apps/client/src/plugins/games/qq-farm/assets/dog-spotted-awake.webp" alt="Spotted Guard Dog" height="64" />
</div>

### 🛋️ My Base & Custom Artwork

- Open **My Base** to design your own `12×8` room with furniture, rotations, custom backgrounds, and uploaded pieces.
- Upload custom **avatars**, **256×320 action sheets**, and **shared office art** at the Art Workshop (`8` shared image slots per teammate).

### 💬 Unified Chat + Local `@T3` / `@agent`

- Focus the bottom bar and type `@` to message **All (`#general`)**, any **teammate (1-on-1 DM)**, or your optional local **`@T3`** / **`@agent`** assistant.

---

## Want to Add Skins, Crops, or Mini-Games?

You do **not** need to be an engineer to help build T3 Gather!

- **Designers, Planners & Non-Tech Teammates:** Start with the [Non-Technical Contributor Guide & Prompt Helpers](docs/non-tech-guide.md) to build skins, art, crops, or mini-games safely with your AI agent.
- **Engineers & Maintainers:** See [TECH_README.md](TECH_README.md) for local Firebase emulators, test suites, CI/CD, and deployment commands.

## Explore More Docs

| Guide                                                                    | Purpose                                                           |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| [TECH_README.md](TECH_README.md)                                         | Developer setup, emulators, verification commands, and deployment |
| [docs/non-tech-guide.md](docs/non-tech-guide.md)                         | Plain-English limits and copy-paste AI Prompt Helpers             |
| [docs/game-systems.md](docs/game-systems.md)                             | Controls, Farm, Personal Base, Arena, and asset quotas            |
| [docs/custom-artwork-and-actions.md](docs/custom-artwork-and-actions.md) | Custom avatars, action sheets, and office scene art               |
| [docs/t3-link.md](docs/t3-link.md)                                       | Optional local T3 activity sync and `@T3` / `@agent` Q&A          |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)                             | Microkernel architecture, platform assumptions, and repo map      |
| [CONTRIBUTING.md](CONTRIBUTING.md)                                       | Contributor tiers, protected paths, and Pull Request workflow     |
