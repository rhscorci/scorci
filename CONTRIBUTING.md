# Contributing

Scorci is a cloud desktop. The Next.js app serves the site, auth, and API. The guest desktop is a Linux GUI. The browser watches it through noVNC. Agents drive it through one MCP endpoint. microsandbox is the default runtime.

## Setup

You need Node.js 20 or newer, pnpm, and Docker. Docker is only for the local PostgreSQL 17 container in `compose.yaml`.

1. Install dependencies.

   ```bash
   pnpm install
   ```

2. Copy the env template and set `BETTER_AUTH_SECRET` to at least 32 bytes. `openssl rand -base64 32` prints one.

   ```bash
   cp .env.example .env
   ```

3. Start PostgreSQL. Session reads fail with `Failed to get session` when this container is down. If the Compose plugin is missing, use `docker-compose up -d`.

   ```bash
   docker compose up -d
   ```

4. Apply database migrations.

   ```bash
   pnpm db:migrate
   ```

5. Start the dev server. It listens at http://localhost:3000.

   ```bash
   pnpm dev
   ```

The variable list is in the README and in `.env.example`. Leave Stripe, X OAuth, and E2B empty for a local app with the microsandbox default. A live desktop also needs a Linux host with `/dev/kvm` and the guest image from `infra/microsandbox/README.md`.

## Commands

These scripts are the `scripts` entries in `package.json`.

| Script          | Command              | What it does                              |
| --------------- | -------------------- | ----------------------------------------- |
| `dev`           | `pnpm dev`           | Start the Next.js dev server              |
| `build`         | `pnpm build`         | Production build                          |
| `start`         | `pnpm start`         | Serve the production build                |
| `lint`          | `pnpm lint`          | Run oxlint                                |
| `format`        | `pnpm format`        | Format with oxfmt                         |
| `typecheck`     | `pnpm typecheck`     | `tsc --noEmit`                            |
| `db:generate`   | `pnpm db:generate`   | Generate Drizzle migrations               |
| `db:migrate`    | `pnpm db:migrate`    | Apply Drizzle migrations                  |
| `db:studio`     | `pnpm db:studio`     | Open Drizzle Studio                       |
| `auth:generate` | `pnpm auth:generate` | Regenerate the Better Auth Drizzle schema |

Husky runs `lint-staged` before each commit. Staged TypeScript and JavaScript files get `oxlint --fix` and `oxfmt`. Staged JSON, CSS, and Markdown get `oxfmt`.

## Pull requests

Open pull requests against `devel`.

Use a commit subject of `type(scope): subject`. Match subjects already on `devel`, such as `feat(analytics): ...`.

Every change needs an entry in `CHANGELOG.md` before the pull request. Follow the entries already in that file. Each one states what changed, then:

- **Reason**: why the change exists.
- **Progress**: what landed, and whether it is done.

Do not commit `.env` or private keys. `.env.example` is the template. `infra/e2b/.env` is the exception already in git. It pins public E2B image names and versions for `infra/e2b/compose.yaml`. It is not a place for API tokens.

## License

This repository is dual licensed under the MIT License (`LICENSE-MIT`) and the Apache License 2.0 (`LICENSE-APACHE`). You may use it under either one. The README links both files.
