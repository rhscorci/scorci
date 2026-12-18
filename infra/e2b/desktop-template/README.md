# Scorci Desktop Template

Persistent Linux GUI desktop image (`scorci-desktop`) for Scorci microVMs, riced to match the Scorci marketing **Paper & Ink** design system.

## Included Stack
- **Base OS**: `debian:trixie` (+ `trixie-backports`)
- **Display & WM**: `Xvfb` (`DISPLAY=:99`, `1440x900x24`) + `openbox` with custom `scorci-paper` and `scorci-ink` themes
- **Desktop Shell**: `quickshell` (Qt6/QML running on X11 with `QT_QUICK_BACKEND=software`) providing a 36px top bar (brand, quick-launchers, centered cat-monitor `LogoMark`, clock, live Paper/Ink toggle, status pill) and a floating bottom dock
- **Wallpapers & Themes**: Generated 1440×900 blueprint-grid wallpapers (`paper.png` / `ink.png`) set via `feh`, `Inter` + `JetBrains Mono` fonts, `Papirus` icons, matching GTK3 CSS, and `xfce4-terminal` (`xterm` fallback) themes
- **Live Theme Switcher**: `/usr/local/bin/scorci-theme {paper|ink|toggle|status|apply}` (persisted at `~/.config/scorci/theme`)
- **Accessibility & Session Bus**: `dbus`, `at-spi2-core`, `libatk-bridge2.0-0t64`, persisted session env at `/tmp/scorci-session.env`
- **Browser VNC**: `x11vnc` (`5900`) + `websockify` / `noVNC` served on port `6080` (`/vnc.html?autoconnect=true&resize=scale`)
- **Persistent Browser**: Headed Google Chrome Stable (`chromium` on `arm64`, `/usr/local/bin/scorci-chrome`) with CDP on `127.0.0.1:9222`, `--force-renderer-accessibility`, and profile stored at `/home/agent/.config/chromium`
- **Agent Automation CLIs**: `agent-browser` (CDP browser control) and `agent-desktop` (Linux AT-SPI desktop UI control), plus `xdotool`, `scrot`, `imagemagick`, `xfce4-terminal`, `pcmanfm`, `git`, `python3`, `jq`
- **Dev Environment (`mise`)**: `/usr/local/bin/mise` enforced for runtime and CLI tool installation, with `/home/agent/.config/mise/config.toml` pre-installing `node@24`, `pnpm`, `bun`, `glow`, `uv`, and `ripgrep`
- **Persistent Home**: `/home/agent/workspace` and `/home/agent/notes`

## Microsandbox image

`docker build --target microsandbox -f e2b.Dockerfile -t scorci-desktop:local .` from this directory is the microsandbox guest. That target sets `SCORCI_GUEST=microsandbox` and `USER root`. The same `start-desktop.sh` also runs when the container user is `agent`. A build with no `--target` stays the E2B image, because the `e2b` stage is last. Load steps for `msb` are in [infra/microsandbox/README.md](../../microsandbox/README.md).

## Build & Register Template

Ensure your E2B Embed stack (`infra/e2b/`) is running and `.env` has `E2B_API_KEY` (and `E2B_API_URL` if pointing at local Embed):

```bash
./scripts/build-desktop-template.sh
```

Then set in `.env`:

```env
E2B_DESKTOP_TEMPLATE=scorci-desktop
```
