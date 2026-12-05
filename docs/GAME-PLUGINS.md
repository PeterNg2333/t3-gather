# Gather game plugins

Gather owns sign-in, the team directory, presence, direct chat, invitations, and the room database adapter. Each game owns its UI, content, state schema, and rules. Games open inside the authenticated Gather shell.

## Add a game

Add `web/src/games/<folder>/plugin.ts` and export a descriptor. Vite discovers these files at build time. Adding a game requires rebuilding the app. Existing core files and the database rules do not need a game-specific registration entry.

```ts
import { lazy } from 'react'
import type { GamePlugin } from '../../core/games'

export default {
  id: 'your-game',
  name: 'Your game',
  description: 'A short description for the Gather game card.',
  icon: '✦',
  defaultRoomId: 'team-room',
  View: lazy(() => import('./Game').then(module => ({ default: module.Game }))),
} satisfies GamePlugin
```

Use a unique lowercase ID with letters, digits and hyphens. Room IDs accept letters, digits, underscores and hyphens, up to 128 characters. The game view receives `GameProps` from `web/src/core/games.ts`.

| Prop | Purpose |
| --- | --- |
| `services.player` | The authenticated caller's UID and display name. |
| `services.now()` | Current time adjusted with the Firebase server time offset. |
| `services.openRoom<State>(roomId)` | A live database subscription and atomic transactions for this game's room. |
| `location` | Game ID, room ID, and an optional player being visited. |
| `teammates` | Known teammates, online status, and activity. |
| `visit(playerId)` | Open another player's view inside the current game and room. |
| `invite(playerId)` | Invite a teammate into the current game location. |
| `chat(playerId)` | Open the teammate's chat in Gather. |

Set `visitLabel` on the descriptor to add a visit action to every teammate in the Gather directory. The farm uses `Visit farm`. Omit it for games without player visits.

## Canvas games with Phaser

Set `layout: 'scene'` on a game descriptor for a full-height scene surface. Gather collapses its navigation and provides the team list and incoming invitations through the top-bar drawer. The plugin still receives the shared services and navigation callbacks.

`web/src/core/PhaserHost.tsx` mounts a Phaser scene, resizes its canvas with the parent surface and destroys the game when the view closes. The React view is the host entry point. The engine owns sprites, hit testing, depth ordering, animation and game HUD rendering.

The farm uses Phaser 3.90 with its automatic WebGL/Canvas renderer. Its `FarmScene.ts` renders the entire field, seed selector, inventory and friends controls into one canvas. The shared room subscription supplies saved state. User actions call the existing farm reducer through `GameRoom.transact()`. Rendering frames do not write to the database. Scene shutdown releases the room subscription.

To add another scene game, export its descriptor and a small view that passes a stable scene instance to `PhaserHost`. Implement the game's scene and rules inside its own folder. The shared room API also supports turn-based state and multiplayer activities independently of the renderer.

## Shared saves and multiplayer

`openRoom` returns the same database-backed port to every game. The Firebase adapter stores a room under `gatherGames/<gameId>/<roomId>`. It supplies revision numbers, timestamps, authenticated actor metadata, and a bounded receipt history. UI subscriptions receive the game's state object, with `null` for an empty room.

```ts
type Match = { turn: string; score: number }
const room = services.openRoom<Match>(location.roomId)

const unsubscribe = room.subscribe(setMatch, error => setError(error.message))

await room.transact((current, { player }) => {
  const match = current ?? { turn: player.uid, score: 0 }
  if (match.turn !== player.uid) throw new Error('Wait for your turn.')
  return { turn: opponentUid, score: match.score + 1 }
})
```

Firebase can rerun the transaction callback after another player writes. Keep the callback synchronous and free of side effects. Return a JSON-compatible object, keep a version field for evolving save formats, and preserve fields owned by other players. Firebase omits empty objects and arrays, so normalize optional maps when reading them.

Resolve a whole action in one transaction. For harvesting or stealing, update the crop yield and the receiving inventory together. For a duel, check the current turn and update both combatants and the next turn together. Use separate room IDs for separate matches. A personal save can live in a room named with the player's UID. Room data is readable by approved team members.

Subscriptions must unsubscribe when the view closes. Handle transaction failures in the game view. The shared room store waits for server confirmation before resolving a save. Reconnecting resumes Firebase subscriptions. Room data persists after views and clients close.

Plugins are trusted code bundled with Gather. They run in the same application as the other features. Database rules enforce team membership, room envelope revisions, chat participant access, and invitation ownership. Game rule enforcement runs in the client reducers for this team PoC. Competitive anti-cheat or private game data needs an authoritative service and a corresponding access model.

## Farm PoC

The Garden plugin shares the `team-garden` room. Each player starts with 30 coins and six plots. Radish, carrot and sunflower mature after 30, 60 and 120 seconds. Planting buys the seed and records the planting timestamp. Growth continues while the view is closed.

Harvest moves remaining produce into the owner's basket and clears the plot. Each visiting teammate can take one crop per planting. The owner keeps at least one crop. Selling converts the player's basket into coins. A room transaction updates all affected farms together.

The Gather directory supplies Chat, Visit farm and Invite actions. Invitations appear in the recipient's Gather sidebar. Joining opens the shared room and, when supplied, the invited player's garden. Multiple tabs have separate presence connections, so closing one tab keeps the user online while another remains connected.

In the farm scene, choose seeds in the bottom toolbar and click an empty diamond plot. Click a ripe crop to harvest it, or to pick one while visiting a friend. The Basket panel sells stored crops. The Friends panel opens teammate visits, chat and invitations. Hovering a plot shows its crop and growth time. Keyboard controls use arrow keys to select a plot, Enter to use it, P for seeds, H for harvest, B for the basket, F for friends and Escape to close a panel.

Starship is also registered as a plugin. Its existing campaign uses local browser saves. The farm demonstrates database-backed asynchronous saves through the shared port.

## Gomoku PvP PoC

The Gomoku plugin (`web/src/games/gomoku/`) demonstrates a live two-player turn-based match on the shared `openRoom` port without changing Gather's core or database rules. Two teammates take the Black and White seats on a 15×15 board (`table-1` by default) or join via Gather's invitation flow. Room transactions enforce seat ownership, turn locking, five-in-a-row win detection across all four axes, full-board draws, resignation, and a two-player rematch vote that swaps colors while keeping personal win counts.

## Run and verify

`corepack pnpm dev` opens the Firebase-backed Gather app using `web/.env.firebase.local`. `corepack pnpm build` and `corepack pnpm start` build and serve the same shell. `corepack pnpm firebase:local` serves it on port 8796 with the existing isolated agent adapter.

For production, approved Google users need `gatherMembers/<UID> = true`, set by a Firebase administrator. The membership entry grants the app permission to read its own approval status. Profiles appear after the member first joins. Deploy the updated `database.rules.json` together with the web app when releasing this feature.

Run the multiplayer smoke check against local emulators with Firebase CLI and Java 21 installed.

```powershell
firebase emulators:exec --only auth,database --project demo-t3-gather "corepack pnpm team:smoke"
```

The check uses three independent authenticated clients and an unapproved account. It verifies presence disconnect/reconnect, multi-tab behavior, persisted chat, invitation ownership, concurrent farm joins, offline growth by an older planting timestamp, competing harvest/steal operations, sales, and a separate turn-based game's state schema. It also rejects unauthorized reads, forged chat senders, and partial room overwrites. A forced transaction conflict checks that rejected reducers settle correctly after an SDK retry and that invalid saves leave the room usable.

For local UI exploration, set `VITE_GATHER_EMULATOR=1` in the local Firebase environment, start the Auth and Database emulators, then start Gather. The Auth emulator popup can create a simulated Google user. Enable that UID in the local Database emulator's `gatherMembers` map. Emulator identities and data are separate from production.
