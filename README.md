<div align="center">

![License: MIT OR Apache-2.0](https://img.shields.io/badge/License-MIT_OR_Apache--2.0-blue?style=flat-square)
![Next.js 16](https://img.shields.io/badge/Next.js-16-000000?style=flat-square)
![React 19](https://img.shields.io/badge/React-19-149ECA?style=flat-square)
![Elysia v2](https://img.shields.io/badge/Elysia-v2-3B82F6?style=flat-square)
![Better Auth 1.7](https://img.shields.io/badge/Better_Auth-1.7-111827?style=flat-square)
![PostgreSQL 17](https://img.shields.io/badge/PostgreSQL-17-4169E1?style=flat-square)
![E2B Firecracker](https://img.shields.io/badge/E2B-Firecracker-F97316?style=flat-square)

# Scorci

<p>
  <b>A persistent cloud desktop for your AI agent.</b> The browser watches and takes over a Linux GUI through noVNC. Agents drive that desktop through one authenticated MCP endpoint. The default runtime is microsandbox. <code>DESKTOP_RUNTIME=e2b</code> boots the same guest on E2B Firecracker.
</p>

<p>
  <a href="https://scorci.cloud">scorci.cloud</a> ·
  <a href="https://x.com/scorci_">X</a> ·
  <a href="https://www.npmjs.com/package/scorci-cli">npm</a> ·
  <a href="#overview">Overview</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#app-surfaces">App</a> ·
  <a href="#plans">Plans</a> ·
  <a href="#http-api">API</a> ·
  <a href="#mcp-tools">MCP Tools</a> ·
  <a href="#quick-start">Quick Start</a> ·
  <a href="#desktop-infrastructure-e2b">Desktop Infra</a> ·
  <a href="#scripts--tooling">Scripts</a>
</p>

</div>

---

## What Scorci adds

- **Steer live**: while you watch, type a note beside the screen. The agent reads it at its next tool call and answers with `steer_reply`, so you correct it without taking the mouse.
- **Replay + run report**: every tool call is recorded with the picture taken after it. Scrub back through a run in the dashboard, share it as a read-only link (`/r/<token>`), or ask the agent for `run_report` (duration, steps, errors, sites, files, hand-offs).
- **Fork & parallel**: `desktop_fork` copies a checkpoint into worker desktops that run side by side; `desktop_workers` and `desktop_worker_stop` manage them, and steer notes can target one worker.

## Overview

Running computer-use agents on a personal laptop exposes local files and fights over the cursor; running them in stateless sandboxes forces re-authentication on every task. Scorci gives each user a dedicated, persistent Linux GUI desktop that stays signed in across pauses and connects to any MCP client without a local daemon.

- **Persistent Linux GUI Desktop**: Dedicated Ubuntu 24.04 microVM (`Xvfb` `DISPLAY=:99`, `openbox`, headed Chrome for Testing on CDP `127.0.0.1:9222`, persistent `/home/agent`) that pauses when idle and resumes with sessions and files intact.
- **Single Authenticated MCP Endpoint (`/mcp`)**: OAuth-protected via `@better-auth/mcp`, exposing browser (CDP), native UI (AT-SPI), coordinate GUI, shell, file, and VM snapshot tools. `/api/mcp` still answers as an alias.
- **Live Browser VNC & Human Takeover (`/desktop`)**: Real-time `noVNC` stream with an active takeover lock that pauses incoming MCP mutations while a human steps in for 2FA, SSO, or CAPTCHAs, while recording an audit trail.
- **Auth, Organizations & Billing**: Better Auth (X/Twitter OAuth, plus email sign-in for existing accounts) backed by PostgreSQL 17 + Drizzle ORM, plus Stripe billing (`Free`, `Personal`, and `Team`). New email sign-up, password reset, and email verification are disabled.
- **Team watch & handoff**: Org members can watch a shared desktop. Takeover handoff is a Team-plan control. Owners can mark a desktop private.
- **Checkpoints & live audit**: Save, restore, and delete VM snapshots. `/desktop` follows desktop state, audit, and snapshots over SSE.

## Architecture

```mermaid
flowchart LR
  Client["Browser / MCP Client"] --> Web["Next.js 16 + Elysia v2"]
  Web --> Auth["/api/auth"]
  Web --> MCP["/mcp and /api/mcp"]
  Web --> Desk["/api/desktop + SSE /events"]
  Web --> Bill["/api/billing"]
  Web --> DB["PostgreSQL 17 (Drizzle ORM)"]
  Desk --> E2B["E2B Embed (infra/e2b)"]
  E2B --> VM["Firecracker Desktop MicroVM (Xvfb, noVNC :6080, Chrome CDP :9222, AT-SPI)"]
```

### Repository Layout

```text
app/            App Router: marketing, docs, legal, auth, settings, organization, desktop, /mcp
components/     Marketing collage, desktop console, Better Auth UI, shadcn/ui primitives
server/         Elysia v2 API, Better Auth, Drizzle schema & migrations, MCP server, E2B client
lib/            Auth client, Eden client, plans, MCP client guides, server helpers
infra/e2b/      Pinned E2B Embed Compose stack and scorci-desktop Dockerfile/runtime scripts
infra/microsandbox/  Load guide for the microsandbox target of the E2B desktop image
scripts/        Template build (build-desktop-template.sh) and E2B Embed sync (fetch-e2b-embed.sh)
```

## App surfaces

| Path                                                            | What it is                                              |
| --------------------------------------------------------------- | ------------------------------------------------------- |
| `/`                                                             | Marketing landing                                       |
| `/docs`                                                         | MCP client setup (Claude, Cursor, Codex, and others)    |
| `/docs.md`, `/llms.txt`                                         | Same guides as markdown for agents                      |
| `/legal`, `/legal/terms`, `/legal/privacy`, `/legal/disclaimer` | Legal pages                                             |
| `/auth/*`                                                       | Sign-in, sign-up, and the rest of the Better Auth views |
| `/desktop`                                                      | Own desktop, or `?member=` to watch a teammate          |
| `/settings/*`                                                   | Account, organizations, billing                         |
| `/organization/*`                                               | Team people, billing, and org settings                  |

`/desktop` still loads before a desktop image is built. Start, pause, and the VNC frame use microsandbox by default, with no `E2B_*` values. Set `DESKTOP_RUNTIME=e2b` and the E2B template only when that stack should boot the desktop. MCP URL, audit, and team controls still render.

The console is a paper/ink canvas (`data-marketing`). Theme follows `next-themes` (`d` toggles light/dark when focus is not in a field). Portaled menus and dialogs read the same tokens from `html[data-ink]`.

## Plans

Limits live in [lib/plans.ts](lib/plans.ts). Stripe price IDs are optional in dev.

| Plan     | Price       | MCP calls / day | Snapshots | Audit   | Shared VNC | Handoff |
| -------- | ----------- | --------------- | --------- | ------- | ---------- | ------- |
| Free     | $0          | 300             | 3         | 30 days | watch      | no      |
| Personal | coming soon | unlimited       | 10        | 30 days | watch      | no      |
| Team     | coming soon | unlimited       | 25        | 90 days | watch      | yes     |

## HTTP API

Auth is a session cookie, except MCP which uses OAuth (`@better-auth/mcp`).

| Method       | Path                                       | Purpose                                      |
| ------------ | ------------------------------------------ | -------------------------------------------- |
| `*`          | `/api/auth/*`                              | Better Auth                                  |
| `*`          | `/mcp`, `/api/mcp`                         | Authenticated MCP                            |
| `GET`        | `/api/desktop`                             | Own desktop, audit, snapshots, entitlement   |
| `POST`       | `/api/desktop/start`                       | Boot or resume                               |
| `POST`       | `/api/desktop/pause`                       | Pause the VM                                 |
| `POST`       | `/api/desktop/terminate`                   | Destroy the sandbox                          |
| `POST`       | `/api/desktop/takeover`                    | Owner lock                                   |
| `POST`       | `/api/desktop/share`                       | Share with the org or keep private           |
| `GET`/`POST` | `/api/desktop/snapshots`                   | List or create a checkpoint                  |
| `POST`       | `/api/desktop/snapshots/:id/restore`       | Restore                                      |
| `DELETE`     | `/api/desktop/snapshots/:id`               | Delete                                       |
| `GET`        | `/api/desktop/team`                        | Org member strip                             |
| `GET`        | `/api/desktop/team/:memberUserId`          | Teammate desktop                             |
| `POST`       | `/api/desktop/team/:memberUserId/takeover` | Team handoff                                 |
| `GET`        | `/api/desktop/events`                      | SSE: `sync`, `audit`, `desktop`, `snapshots` |
| `GET`        | `/api/billing/summary`                     | Billing summary for the signed-in user       |

## MCP Tools

All tools are served from `/mcp` via [server/routes/mcp/index.ts](server/routes/mcp/index.ts) and respect the active human-takeover lock. `/api/mcp` still answers as an alias.

| Tool                 | Purpose                                                                  |
| -------------------- | ------------------------------------------------------------------------ |
| `desktop_status`     | Inspect desktop runtime state and takeover lock                          |
| `desktop_browser`    | Drive persistent Chrome via `agent-browser` over CDP (`127.0.0.1:9222`)  |
| `desktop_ui`         | Inspect and interact with Linux UI elements via `agent-desktop` (AT-SPI) |
| `desktop_screenshot` | Capture a screenshot of `DISPLAY=:99`                                    |
| `desktop_click`      | Coordinate pointer click fallback on X11                                 |
| `desktop_type`       | Keyboard typing and key-combo fallback on X11                            |
| `desktop_shell`      | Execute shell commands inside the desktop VM                             |
| `desktop_file`       | Read and write files inside `/home/agent`                                |
| `desktop_snapshot`   | List, create, and restore VM snapshots                                   |

Connect any MCP-compatible client to your deployment's `/mcp` endpoint:

```json
{
  "mcpServers": {
    "scorci": {
      "url": "http://localhost:3000/mcp"
    }
  }
}
```

## Quick Start

### Prerequisites

- Node.js `20+` and `pnpm`
- Docker (for local PostgreSQL 17 via [compose.yaml](compose.yaml))
- **For live desktop microVMs**: A Linux host with `/dev/kvm` (or Apple Silicon M3+ on macOS 15+ running a Lima Linux VM with nested virtualization)

### Local Setup

1. Install dependencies:

   ```bash
   pnpm install
   ```

2. Create `.env` from [.env.example](.env.example) and set `BETTER_AUTH_SECRET` (for example with `openssl rand -base64 32`):

   ```bash
   cp .env.example .env
   ```

3. Start PostgreSQL 17. Session reads fail with `Failed to get session` if this container is down.

   ```bash
   docker compose up -d
   ```

   If the Compose plugin is missing, use `docker-compose up -d` instead.

4. Run database migrations:

   ```bash
   pnpm db:migrate
   ```

5. Start the development server at `http://localhost:3000`:

   ```bash
   pnpm dev
   ```

### Environment Variables

See [.env.example](.env.example) for defaults.

| Variable                                                         | Required         | Description                                                                                                                                                              |
| ---------------------------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `DATABASE_URL`                                                   | Yes              | PostgreSQL connection string                                                                                                                                             |
| `NEXT_PUBLIC_APP_URL`                                            | Yes              | Public web app URL (`http://localhost:3000` in dev)                                                                                                                      |
| `NEXT_PUBLIC_POSTHOG_KEY`                                        | No               | PostHog project token. Empty disables analytics. Inlined at build time, so a change needs a rebuild                                                                      |
| `NEXT_PUBLIC_POSTHOG_HOST`                                       | No               | PostHog ingest host. Defaults to `https://us.i.posthog.com`. A managed proxy such as `https://t.scorci.cloud` is valid. Inlined at build time                           |
| `NEXT_PUBLIC_POSTHOG_UI_HOST`                                    | No               | PostHog app UI for the toolbar. Defaults to `https://us.posthog.com`, or `https://eu.posthog.com` when the API host is `https://eu.i.posthog.com`. Inlined at build time |
| `BETTER_AUTH_URL`                                                | Yes              | Base URL serving `/api/auth`                                                                                                                                             |
| `BETTER_AUTH_SECRET`                                             | Yes              | 32+ byte signing secret (`openssl rand -base64 32`)                                                                                                                      |
| `TWITTER_CLIENT_ID` / `TWITTER_CLIENT_SECRET`                    | No               | X (Twitter) OAuth 2.0 credentials                                                                                                                                        |
| `E2B_API_URL` / `E2B_API_KEY` / `E2B_SANDBOX_URL`                | For VMs          | E2B Embed API endpoint, key, and sandbox routing URL                                                                                                                     |
| `E2B_DESKTOP_TEMPLATE`                                           | For VMs          | Desktop template name (`scorci-desktop`)                                                                                                                              |
| `DESKTOP_RUNTIME`                                                | No               | `microsandbox` (default) or `e2b`                                                                                                                                        |
| `MICROSANDBOX_DESKTOP_IMAGE`                                     | For microsandbox | OCI image, default `scorci-desktop:local`                                                                                                                             |
| `MICROSANDBOX_DESKTOP_MEMORY_MIB`                                | No               | Guest RAM in MiB, default `1536` (about 2 GiB with Chrome)                                                                                                               |
| `MICROSANDBOX_VNC_HOST`                                          | No               | Optional. Non-loopback host for a direct local noVNC iframe. `127.0.0.1` uses the app origin                                                                             |
| `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` / `STRIPE_PRICE_*` | For billing      | Stripe checkout, webhooks, and Personal/Team price IDs                                                                                                                   |

## Desktop Infrastructure (E2B)

The microVM runtime lives in [infra/e2b/compose.yaml](infra/e2b/compose.yaml) (separate from the root app Postgres [compose.yaml](compose.yaml) — do not merge them).

1. On a Linux host with `/dev/kvm`, start the E2B Embed stack and forward guest port `3000` to host port `13000` (`E2B_API_URL=http://127.0.0.1:13000`):

   ```bash
   cd infra/e2b && docker compose up -d --wait
   ```

2. Build and register the `scorci-desktop` template:

   ```bash
   ./scripts/build-desktop-template.sh
   ```

3. Refresh pinned upstream Embed files when needed:

   ```bash
   ./scripts/fetch-e2b-embed.sh
   ```

## Desktop on microsandbox

microsandbox is the default desktop runtime. `DESKTOP_RUNTIME=e2b` selects the E2B embed stack. With the default, the app does not read `E2B_API_URL` or `E2B_API_KEY`. The guest image is the `microsandbox` target of `infra/e2b/desktop-template/e2b.Dockerfile`. It has the Paper/Ink wallpaper, Quickshell, headed Chrome on CDP `127.0.0.1:9222`, noVNC, and the guest CLIs the MCP server runs (`agent-browser`, `agent-desktop`, `xdotool`, mise). Build and load steps are in [infra/microsandbox/README.md](infra/microsandbox/README.md). Each desktop uses `MICROSANDBOX_DESKTOP_MEMORY_MIB` (default 1536). Leave about 2 GiB of host RAM per desktop once Chrome is open.

The Next.js process starts the microVMs. On Coolify the app container needs:

```text
--device /dev/kvm
```

Mount a persistent volume at `/var/lib/microsandbox` and set `MSB_HOME` to that path. Load the desktop image into that store once with `msb image load`. The exact settings, env vars, and first-deploy command are in [infra/microsandbox/README.md](infra/microsandbox/README.md).

## Scripts & Tooling

| Script          | Command              | Description                           |
| --------------- | -------------------- | ------------------------------------- |
| `dev`           | `pnpm dev`           | Start Next.js dev server              |
| `build`         | `pnpm build`         | Build production bundle               |
| `start`         | `pnpm start`         | Start production server               |
| `typecheck`     | `pnpm typecheck`     | Run TypeScript (`tsc --noEmit`)       |
| `lint`          | `pnpm lint`          | Run `oxlint`                          |
| `format`        | `pnpm format`        | Format codebase with `oxfmt`          |
| `db:generate`   | `pnpm db:generate`   | Generate Drizzle migrations           |
| `db:migrate`    | `pnpm db:migrate`    | Apply Drizzle migrations              |
| `db:studio`     | `pnpm db:studio`     | Open Drizzle Studio                   |
| `auth:generate` | `pnpm auth:generate` | Regenerate Better Auth Drizzle schema |

Pre-commit hooks (Husky + `lint-staged`) automatically run `oxlint` and `oxfmt` on staged files. Add shadcn/ui primitives with `npx shadcn@latest add <component>`.

## Documentation

- [CONTRIBUTING.md](CONTRIBUTING.md) — Local setup, scripts, and pull request rules
- [infra/e2b/README.md](infra/e2b/README.md) — Self-hosted E2B Embed setup notes
- [infra/e2b/desktop-template/README.md](infra/e2b/desktop-template/README.md) — `scorci-desktop` image stack and build guide

## License

Scorci is dual licensed. You may use it under either license.

- [MIT License](LICENSE-MIT)
- [Apache License 2.0](LICENSE-APACHE)

`LICENSE-MIT` names the copyright holder as Scorci, 2026, the same name and year as the site footer. `LICENSE-APACHE` is the Apache License 2.0 text. Packages you install keep their own licenses.
