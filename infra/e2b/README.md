# E2B Embed

This directory is the official two-file Embed stack from `e2b-dev/runtime`, pinned by `UPSTREAM_SHA`. Refresh it with `scripts/fetch-e2b-embed.sh`.

Embed needs a Linux host with `/dev/kvm`. Docker Desktop on macOS cannot provide that device, and the API listens on port 3000, which this app already uses. Run the stack inside a Linux VM. On Apple silicon that is a Lima VM with nested virtualization, which needs an M3 or newer and macOS 15 or newer. Forward the guest's port 3000 to host port 13000, then point the app at `E2B_API_URL=http://127.0.0.1:13000`.

```bash
cd infra/e2b
docker compose up -d --wait
```

The app's Postgres in the root `compose.yaml` is a different database. Do not merge these files.
