# Microsandbox desktop

This guest is the default desktop runtime. The image is the `microsandbox` target of [`infra/e2b/desktop-template/e2b.Dockerfile`](../e2b/desktop-template/e2b.Dockerfile). Wallpaper, Quickshell, fonts, Papirus icons, and the Openbox theme come from that stage. This directory has no Dockerfile. The [microsandbox](https://github.com/superradcompany/microsandbox) TypeScript SDK boots this guest when `DESKTOP_RUNTIME` is unset or `microsandbox`. Set `DESKTOP_RUNTIME=e2b` to use E2B instead. The default path does not need `E2B_API_URL` or `E2B_API_KEY`.

The Next.js server loads the `microsandbox` native module from `node_modules` (`serverExternalPackages` in `next.config.ts`). Do not bundle that addon.

The guest runs Xvfb on `DISPLAY=:99` at 1440x900, Openbox with the Paper/Ink theme, Quickshell (top bar and dock, `QT_QPA_PLATFORM=xcb`, `QT_QUICK_BACKEND=software`), Google Chrome with CDP at `127.0.0.1:9222`, and noVNC on guest port `6080`. The app binds that port on `127.0.0.1` in `20000`–`20999`, derived from the sandbox name. `/desktop` iframes `/api/desktop/vnc/<desktopId>/vnc.html` on the app origin. The browser websocket is `/api/desktop/vnc/<desktopId>/websockify` on the same origin, and the app pipes it to `127.0.0.1`.

Each desktop asks for `MICROSANDBOX_DESKTOP_MEMORY_MIB` mebibytes, default `1536`. A guest capped at 1536 MiB, with Chrome open on example.com and Quickshell running, peaked at 360 MiB and was not killed, so the default stays 1536. Leave extra host RAM for the microVM and the app. The root disk is 8 GiB.

The guest matches the tools the MCP server runs inside the VM: `agent-browser --cdp http://127.0.0.1:9222`, `agent-desktop` on the AT-SPI bus, `xdotool`, `scrot`, ImageMagick, `xfce4-terminal`, `pcmanfm`, `git`, `python3`, and `jq`. `desktop_shell` rejects apt and the other system package managers, so mise is installed with `node@24`, `pnpm`, `bun`, `glow`, `uv`, and `ripgrep` under `/home/agent/.config/mise/config.toml`. Chrome is headed on `DISPLAY=:99` with CDP at `127.0.0.1:9222`. The microVM has no GPU, so Chrome is started with `--no-sandbox --disable-gpu --disable-dev-shm-usage`.

## Coolify

The app container is the process that starts the microVMs. The `msb` binary comes from the `microsandbox` npm package. Its state (image cache, VM disks, database) is `MSB_HOME`, which defaults to `~/.microsandbox`.

On the CachyOS host, `/dev/kvm` is already on the machine. The container does not see it unless Coolify adds the device. Do not use host networking and do not publish `20000`–`20999`. `MICROSANDBOX_VNC_BIND` stays `127.0.0.1`. Traefik and the Cloudflare tunnel already carry the app port, including the websocket upgrade.

`MICROSANDBOX_VNC_HOST` is optional. Leave it at `127.0.0.1` (or unset) so the iframe uses the app origin. Set it to a non-loopback name only when a browser on that network should open the published port directly. Production CSP then allows `http://<MICROSANDBOX_VNC_HOST>:*` and `https://<MICROSANDBOX_VNC_HOST>:*`.

Coolify application settings:

| Setting | Value |
| --- | --- |
| Custom Docker Options | `--device /dev/kvm` |
| Persistent volume | host path mounted at `/var/lib/microsandbox` |
| Memory limit | at least 4 GiB for the app plus one desktop; add about 2 GiB per extra desktop |

Environment (no `E2B_*` values):

```text
MSB_HOME=/var/lib/microsandbox
DESKTOP_RUNTIME=microsandbox
MICROSANDBOX_DESKTOP_IMAGE=scorci-desktop:local
MICROSANDBOX_DESKTOP_MEMORY_MIB=1536
MICROSANDBOX_DESKTOP_CPUS=2
MICROSANDBOX_VNC_BIND=127.0.0.1
```

`DESKTOP_RUNTIME` can be omitted. The default is already `microsandbox`.

First deploy, after the container is running and the volume is mounted. Docker tags are not visible to `msb` until this load. Run it on the host, writing into the same `MSB_HOME` the container uses:

```bash
docker build \
  -f infra/e2b/desktop-template/e2b.Dockerfile \
  --target microsandbox \
  -t scorci-desktop:local \
  infra/e2b/desktop-template
docker save scorci-desktop:local -o /var/lib/microsandbox/scorci-desktop.tar
docker exec -e MSB_HOME=/var/lib/microsandbox <app-container> \
  msb image load -i /var/lib/microsandbox/scorci-desktop.tar -t scorci-desktop:local
```

`msb` here is the binary from the `microsandbox` npm package at v0.8.4 (`pnpm exec msb` if it is not on `PATH`). Repeat the load only when the desktop image changes. The volume keeps the image cache and each desktop disk across redeploys. A new empty volume boots nothing until `msb image load` has been run once.

An existing desktop does not pick up a newly loaded image. Create uses `pullPolicy` `if-missing`, and the sandbox disk stays on the old rootfs. After `msb image load`, remove that desktop and create it again.

## Load the image from Actions

Run `.github/workflows/desktop-image.yml` from the Actions tab, or push a change under `infra/e2b/desktop-template/` to `devel`. The workflow runs only on a repository-scoped self-hosted runner labeled `scorci-host`.

That runner is a container on the deploy host. The host Docker socket is mounted, so `docker` commands use the host daemon. Mounting the host Docker socket gives root-equivalent access to the host.

The job builds the `microsandbox` target of `infra/e2b/desktop-template/e2b.Dockerfile`. `docker save` writes that image to a tar. `msb image load` runs inside the nightly app container. The container name filter is the Actions variable `NIGHTLY_APP_CONTAINER_FILTER`. When that variable is empty, the filter is `g57crpqxgmnmwbr4qgwpkpu0`.

`msb image load` updates the image cache. Existing desktop microVMs keep their old disk. Recreate those desktops after a new image loads.

The `docker build` in the Coolify section above stays the manual command. This section is the Actions path. It uses `infra/e2b/desktop-template/e2b.Dockerfile`.

There is no registry push in this repo. A later deploy can replace the `docker save` step with `msb image pull <registry-ref>` into the same `MSB_HOME` when that image is published.

## Manual check

1. Confirm `/dev/kvm` is readable and writable by the app user.
2. Build `scorci-desktop:local` with `docker build --target microsandbox` of `infra/e2b/desktop-template/e2b.Dockerfile`.
3. Load the tar with `msb image load -i /tmp/scorci-desktop.tar -t scorci-desktop:local`.
4. Run `node --experimental-strip-types --import ./scripts/register-ts-hooks.mjs scripts/verify-microsandbox-desktop.ts`. The app default is already microsandbox, so this check does not set `DESKTOP_RUNTIME` or any `E2B_*` variable.
5. Expect CDP `Browser` in the log, `typed` from `submit_code`'s script, the OTP field equal to `482913`, a PNG under `/tmp/scorci-msb-desktop.png`, and HTTP 200 from the printed noVNC URL.
6. Open `/desktop` on the dev server. The frame URL is on the app origin (`/api/desktop/vnc/<desktopId>/vnc.html`), not the printed port. Take control still toggles `view_only` on that URL.
