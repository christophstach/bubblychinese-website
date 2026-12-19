# Bubbly Chinese Website

Monorepo for the Bubbly Chinese Academy website, shared UI components, and Cloudflare Workers infrastructure.

## Workspace Layout

- `apps/web` (`@bubblychinese/web`) — SolidJS 2.0 + TanStack Router + Vite 8 SSR marketing site deployed to Cloudflare Workers.
- `packages/ui` (`@bubblychinese/ui`) — Shared design tokens, CSS primitives, and SolidJS UI components (including the `BobaMascot` sprite asset).
- `infra` (`@bubblychinese/infra`) — Alchemy v2 (Effect v4) infrastructure stack using `Cloudflare.Website.Vite` and `Cloudflare.state()`. See [infra/README.md](./infra/README.md) for deployment setup.

## Getting Started

```bash
pnpm install
pnpm dev
```

## Scripts

| Command             | Description                                                    |
| ------------------- | -------------------------------------------------------------- |
| `pnpm dev`          | Start the Alchemy local dev environment (`workerd` + Vite HMR) |
| `pnpm dev:web`      | Start the standalone `@bubblychinese/web` Vite dev server      |
| `pnpm build`        | Build `@bubblychinese/web` (`dist/client` + `dist/server`)     |
| `pnpm lint`         | Run `oxlint --deny-warnings` across the repo                   |
| `pnpm format`       | Format files with `oxfmt`                                      |
| `pnpm format:check` | Verify formatting with `oxfmt`                                 |
| `pnpm typecheck`    | Typecheck all workspace packages with Effect-patched `tsc`     |
| `pnpm test`         | Run Vitest suites (SSR/a11y + DOM component tests)             |
| `pnpm check`        | Run format check, lint, typecheck, tests, and build in full    |
