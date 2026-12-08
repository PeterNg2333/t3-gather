---
name: gather-dev-cheatsheet
description: >-
  Technical cheat sheet and architecture assumptions for building features in
  T3 Gather. Covers Firestore/RTDB limits, deterministic GameRoom state, React
  UI layout rules, and Phaser Engine Kit / Plugin boundaries. Read before
  modifying code.
---

# T3 Gather Development Cheat Sheet

Read the reference guide that matches your task before editing code:

- **Database, persistence, quotas, or game state:** Read [references/firestore-and-limits.md](references/firestore-and-limits.md).
- **React components, dialogs, chat, or responsive layout:** Read [references/react-ui-and-layout.md](references/react-ui-and-layout.md).
- **2D maps, Phaser scenes, sprites, skins, or new game plugins:** Read [references/phaser-and-plugins.md](references/phaser-and-plugins.md).

## Platform Assumptions Summary

1. **Team size:** ~30 trusted, verified Google-allowlisted teammates. Public internet users are untrusted.
2. **Serverless Spark free tier:** Zero Cloud Functions and zero Firebase Storage. All validation runs in Firestore/RTDB Security Rules and client reducers.
3. **Live save preservation:** Existing teammates have live documents in production Firestore. Never reset or break old saves; always default missing fields safely.
4. **Local emulator sandbox:** Local development and CI always run against `demo-t3-gather` emulators. Contributors never need production secrets.
5. **Strict layer boundaries:** Plugins talk only to `@/kernel/sdk.ts`, `@/shared/*`, and (for games) `@/engine/kit.ts`. Never import `firebase/*` or sibling plugins directly.
6. **Workspace hygiene:** Commit only global architecture and team guides to `docs/`. Keep personal notes in gitignored `.docs/` and personal scratch scripts in gitignored `.scripts/`.
