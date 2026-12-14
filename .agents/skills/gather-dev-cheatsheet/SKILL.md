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

## Code Rules

Apply these rules to new and changed code.

1. **Helpers for nested ternaries:**
   - A named helper that replaces a nested ternary can have only one caller.
   - This helper is exempt from `maintainable/single-use-helper`. Do not inline it.
2. **Ref callbacks:**
   - Test each ref callback in this sequence: attach, detach, attach again.
   - After the second attach, verify that the feature still works. React can attach the same callback again.
   - For an example, see `apps/client/tests/plugins/games/qq-farm/animal-animator.test.ts`.
3. **Test-only methods:**
   - Do not keep a method in `apps/client/src/` if only tests call it.
   - Test through the methods that the app calls. Constructor dependencies with production defaults are permitted.
4. **Limits in save schemas:**
   - Do not read a maximum directly from a game value that can decrease. Old saves can contain a larger value.
   - Put a fixed stored limit in the schema. Lower old values in the save migration.
   - `pnpm check:smells` rejects catalog imports in changed `*.dto.ts` files. Types and `*_IDS` lists are permitted.
   - The check does not find limits from `constants.ts`. Review these limits manually.
   - If a catalog value can never decrease, add `@bypass maintainable/save-limit-tracks-balance -- <reason>` above the import.
