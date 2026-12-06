# Repository Language

Use English for documentation, code identifiers and comments, configuration labels, and default UI text.

# File Naming and Organization

- Use **PascalCase** only for modules and UI components (for example, React components `*.tsx` or scene modules such as `LobbyScene.ts`).
- Use **server-like lowercase naming** (`kebab-case` with role suffixes such as `*.dto.ts`, `*.helper.ts`, `*.service.ts`, `*.registry.ts`, `*.resolver.ts`, `*.scope.ts`, `*.host.ts`, `constants.ts`, `types.ts`) for all other files.
- Keep unit tests in `apps/client/tests/` mirrored by layer/module (`tests/shared/`, `tests/kernel/`, etc.), keeping `apps/client/src/` production-only.
