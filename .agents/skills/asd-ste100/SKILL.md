---
name: asd-ste100
description: >-
  Write clear, concise English technical documentation following the ASD-STE100
  Simplified Technical English standard. Use whenever creating or updating
  repository documentation in docs/, README.md, CONTRIBUTING.md, AGENTS.md, or
  skill guides.
---

# ASD-STE100 Documentation Standard

All committed repository documentation MUST be written in clear English. Follow these ASD-STE100 Simplified Technical English rules so both technical and non-technical teammates can read every document without ambiguity.

## Core Rules

1. **Use active voice.** State who performs the action.
   - Good: `The client sends position updates to RTDB.`
   - Bad: `Position updates are sent to RTDB.`
2. **Keep sentences short.**
   - Procedural instructions: maximum **20 words** per sentence.
   - Descriptive text: maximum **25 words** per sentence.
3. **Put one instruction per sentence.** Do not combine multiple actions with "and then" unless they happen together.
   - Good: `Run corepack pnpm emulators. Open a second terminal and run corepack pnpm dev.`
   - Bad: `Run corepack pnpm emulators and then open a second terminal so that you can start the dev server.`
4. **Use imperative verbs for steps.** Start each step with a clear action verb (`Run`, `Open`, `Create`, `Verify`, `Stop`).
5. **Use one word for one meaning.** Keep terms consistent across all docs (`emulator`, `allowlist`, `skin`, `plugin`, `GameRoom`, `Pull Request`).
6. **Avoid long noun clusters.** Use at most three nouns in a row. Add prepositions when needed.
   - Good: `rules for asset library storage`
   - Bad: `asset library storage quota enforcement rules`
7. **Avoid filler and vague words.** Remove phrases such as `basically`, `simply`, `in order to`, `please note that`, `it should be noted`, and `etc.`. State exact examples or exact limits.
8. **State conditions first.** Put `If` or `When` at the start of the sentence.
   - Good: `If a change modifies Tier 3 files, ask a maintainer to review the Pull Request.`
   - Bad: `Ask a maintainer to review the Pull Request if a change modifies Tier 3 files.`
9. **Keep personal notes out of `docs/`.** Commit only evergreen global architecture, system contracts, and team guides to `docs/`. Place personal plans, scratch notes, and session logs in gitignored `.docs/`.

## Quick Review Checklist

Before committing a documentation change, verify:

- Every file is in English.
- Every sentence is short, active, and specific.
- No outdated branch names, temporary session logs, or dead file links remain.
- Code paths, commands, and numeric limits match the real codebase.
