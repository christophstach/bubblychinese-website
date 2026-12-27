# Bubbly Chinese Website

Monorepo for the Bubbly Chinese Academy website, shared UI components, and Cloudflare Workers infrastructure.

## Workspace Layout

- `apps/web` (`@bubblychinese/web`) — SolidJS 2.0 + TanStack Router + Vite 8 SSR marketing site deployed to Cloudflare Workers.
- `apps/members`, `apps/admin` — Private portals for students and for Ines.
- `apps/api` (`@bubblychinese/api`) — Private API Worker with the database, sign-in, bookings, payments and mail.
- `packages/contracts`, `packages/portal`, `packages/site-api` — API contracts, shared portal logic without UI and the forwarding from the sites to the API.
- `packages/ui` (`@bubblychinese/ui`) — Shared design tokens, CSS primitives, and SolidJS UI components, including the screens both portals share and the `BobaMascot` sprite asset.
- `infra` (`@bubblychinese/infra`) — Alchemy v2 (Effect v4) infrastructure stack using `Cloudflare.Website.Vite` and `Cloudflare.state()`. See [infra/README.md](./infra/README.md) for deployment setup.

## Getting Started

```bash
pnpm install
pnpm dev
```

## Scripts

| Command              | Description                                                    |
| -------------------- | -------------------------------------------------------------- |
| `pnpm dev`           | Start the Alchemy local dev environment (`workerd` + Vite HMR) |
| `pnpm dev:web`       | Start the standalone `@bubblychinese/web` Vite dev server      |
| `pnpm build`         | Build the website, both portals and the API                    |
| `pnpm lint`          | Run type-aware `oxlint` across the repo, no warnings allowed   |
| `pnpm format`        | Format files with `oxfmt`                                      |
| `pnpm format:check`  | Verify formatting with `oxfmt`                                 |
| `pnpm typecheck`     | Typecheck all workspace packages with Effect-patched `tsc`     |
| `pnpm test:unit`     | Fast Node tests, for the edit loop                             |
| `pnpm test`          | Run every Vitest suite                                         |
| `pnpm test:identity` | Browser journeys against the built Workers                     |
| `pnpm check`         | Run format check, lint, typecheck, tests, and build in full    |
