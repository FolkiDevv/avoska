# Notes for coding agents

Авоська is a shopping list for a family that works without a network: a React PWA, a self-hosted
sync server and one shared Yjs document per family.

## Layout

Bun workspaces. Bun is the package manager, the test runner and the server runtime.

- `apps/web`: the PWA (Vite, React). `src/` follows [Feature-Sliced Design](https://fsd.how):
  `app` → `pages` → `widgets` → `features` → `entities` → `shared`. A layer imports only from the
  layers after it, never a neighbour slice, and only through the slice's `index.ts`. Create a layer
  when the first code needs it; code only one page uses stays in that page. Imports between slices
  use `@/`, inside a slice they are relative.
- `apps/server`: the sync server and the admin commands.
- `packages/domain`: rules both apps share. Pure TypeScript: no React, no Bun or Node APIs.

The apps never import each other. Steiger checks the inside of `apps/web/src`; Biome checks the
borders between packages, kebab-case file names, import cycles and undeclared dependencies.

## Checks

`bun run check` runs everything CI runs: Biome, Steiger, `tsc`, tests and the build.
`bun run lint:fix` formats and applies safe fixes.

Fix the code, not the rule. An exception is a `biome-ignore` with a reason on one line; changing a
rule in a config needs the owner's agreement.

## Review notes

- Offline is a normal state. Every edit works without a network, and edits made offline on two
  phones merge without lost or doubled items.
- The server enforces family rights; a hidden button protects nothing. Only the head of a family
  invites and removes members.
- An invite code is short-lived, works once and lets in without a confirmation. A code for other
  people never lets in as the head: the head has a separate code for own devices. Families are
  created only by the admin's command in the server container, never over the network.
- Everything a client sends is untrusted, Yjs updates and photos included.
- A purchase keeps when the item got into the cart and who put it there, a person or the app. The
  forecast needs both, and they cannot be restored later.
- The app talks only to its own server: no third-party services, CDNs or analytics.

## Rules

- Code, comments and commit messages are in English. The interface, PR titles and PR descriptions
  are in Russian.
- The repository is public. Addresses, tokens and other values of the real installation come from
  environment variables and never get into code, tests or commits.
- A dependency is pinned to an exact version (`bun add --exact`).
