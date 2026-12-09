# Bubbly Chinese Website

Monorepo for the Bubbly Chinese Academy website, shared UI components, and Cloudflare Workers infrastructure.

## Workspace Layout

- `apps/web` (`@bubblychinese/web`) — SolidJS + TanStack Router + Nitro v3 SSR marketing site deployed to Cloudflare Workers.
- `packages/ui` (`@bubblychinese/ui`) — Shared design tokens, CSS primitives, and SolidJS UI components (including the `BobaMascot` sprite asset).
- `infra` (`@bubblychinese/infra`) — Alchemy v2 (Effect v4) infrastructure stack for Cloudflare Workers. See [infra/README.md](./infra/README.md) for deployment setup.

## Getting Started

```bash
pnpm install
pnpm dev
```

## Scripts

| Command             | Description                                                 |
| ------------------- | ----------------------------------------------------------- |
| `pnpm dev`          | Start the `@bubblychinese/web` Vite dev server              |
| `pnpm build`        | Build `@bubblychinese/web` for Cloudflare Workers           |
| `pnpm lint`         | Run `oxlint --deny-warnings` across the repo                |
| `pnpm format`       | Format files with `oxfmt`                                   |
| `pnpm format:check` | Verify formatting with `oxfmt`                              |
| `pnpm typecheck`    | Typecheck all workspace packages with `effect-tsgo`         |
| `pnpm test`         | Run Vitest suites across workspace packages                 |
| `pnpm check`        | Run format check, lint, typecheck, tests, and build in full |
