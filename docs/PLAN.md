# T3 Gather Production Plan

All core proof-of-concept experiments (encrypted shared agent, team presence/chat/invitations, game plugin discovery, QQ Farm async sync, Gomoku turn-based PvP, and Starship campaign) have been validated locally.

## Phase 0 — Archive PoCs and Reset to Minimal Init

1. Move the current prototype implementation (`web/`, `tests/`, `scripts/`, `docs/` PoC references, etc.) into `poc/` as an archive.
2. Leave a clean, empty, minimal initialized base project structure at the repository root before starting production implementation.

## Phase 1 — Core Feature Delivery Order

Build the production application in this sequence:

1. **QQ Farm Mini-Game**
   - Production QQ Farm experience built as a clean game plugin: planting, offline growth, harvesting, selling, visiting teammates' farms, stealing, and atomic multiplayer state consistency.
2. **Basic Launch Lobby with Custom 2D Pixel Avatars and UI Plugins**
   - Gather-style 2D virtual launch hall with custom 2D pixel characters, live presence, and interactive entry points.
   - Pluggable UI/theme skins (such as a Seer Starship UI plugin or Pokemon-style UI plugin) decoupled from the core lobby.
3. **Group Chat and Inbox Chat (Without Agent)**
   - Team group chat and direct inbox chat strictly for teammate communication (no embedded T3 agent in chat; agent sharing stays separate).
4. **Link to T3 and Auto-Update**
   - Integration linking Gather with T3 workflows and an automatic update path for teammates.
5. **Firestore Configuration and Security Rules**
   - Relevant Firestore configuration, data model, indexes, and security rules supporting the lobby, QQ Farm, and team chat.
