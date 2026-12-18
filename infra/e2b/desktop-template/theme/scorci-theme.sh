#!/usr/bin/env bash
set -euo pipefail

HOME_DIR="${HOME:-/home/agent}"
STATE_DIR="$HOME_DIR/.config/scorci"
STATE_FILE="$STATE_DIR/theme"
THEME_ASSETS="/usr/share/scorci"

read_mode() {
  if [ -f "$STATE_FILE" ]; then
    local val
    val="$(tr -d '[:space:]' <"$STATE_FILE" 2>/dev/null || true)"
    if [ "$val" = "ink" ] || [ "$val" = "paper" ]; then
      printf '%s\n' "$val"
      return 0
    fi
  fi
  printf 'paper\n'
}

CMD="${1:-apply}"
CURRENT="$(read_mode)"

case "$CMD" in
  paper|ink)
    MODE="$CMD"
    ;;
  toggle)
    if [ "$CURRENT" = "ink" ]; then
      MODE="paper"
    else
      MODE="ink"
    fi
    ;;
  status)
    printf '%s\n' "$CURRENT"
    exit 0
    ;;
  apply)
    MODE="$CURRENT"
    ;;
  *)
    echo "Usage: scorci-theme {paper|ink|toggle|status|apply}" >&2
    exit 1
    ;;
esac

mkdir -p \
  "$STATE_DIR" \
  "$HOME_DIR/.config/openbox" \
  "$HOME_DIR/.config/gtk-3.0" \
  "$HOME_DIR/.config/xfce4/terminal"

printf '%s\n' "$MODE" >"$STATE_FILE"

# 1. GTK3 theme & color scheme
cp "$THEME_ASSETS/gtk/settings-${MODE}.ini" "$HOME_DIR/.config/gtk-3.0/settings.ini"
cp "$THEME_ASSETS/gtk/gtk-${MODE}.css" "$HOME_DIR/.config/gtk-3.0/gtk.css"

if command -v gsettings >/dev/null 2>&1 && [ -n "${DBUS_SESSION_BUS_ADDRESS:-}" ]; then
  if [ "$MODE" = "ink" ]; then
    gsettings set org.gnome.desktop.interface color-scheme 'prefer-dark' 2>/dev/null || true
    gsettings set org.gnome.desktop.interface icon-theme 'Papirus-Dark' 2>/dev/null || true
  else
    gsettings set org.gnome.desktop.interface color-scheme 'prefer-light' 2>/dev/null || true
    gsettings set org.gnome.desktop.interface icon-theme 'Papirus-Light' 2>/dev/null || true
  fi
fi

# 2. Terminal configs (xfce4-terminal + xterm fallback)
cp "$THEME_ASSETS/terminal/terminalrc-${MODE}" "$HOME_DIR/.config/xfce4/terminal/terminalrc"
cp "$THEME_ASSETS/terminal/Xresources-${MODE}" "$HOME_DIR/.Xresources"

# 3. Openbox rc.xml + menu.xml
if [ ! -f "$HOME_DIR/.config/openbox/rc.xml" ]; then
  cp "$THEME_ASSETS/openbox/rc.xml" "$HOME_DIR/.config/openbox/rc.xml"
fi
if [ ! -f "$HOME_DIR/.config/openbox/menu.xml" ]; then
  cp "$THEME_ASSETS/openbox/menu.xml" "$HOME_DIR/.config/openbox/menu.xml"
fi

sed -i -E "s#<name>scorci-(paper|ink)</name>#<name>scorci-${MODE}</name>#g" \
  "$HOME_DIR/.config/openbox/rc.xml"

# 4. Live X11 updates (wallpaper, Xresources, Openbox reconfigure)
if [ -n "${DISPLAY:-}" ]; then
  if command -v feh >/dev/null 2>&1 && [ -f "$THEME_ASSETS/wallpapers/${MODE}.png" ]; then
    feh --no-fehbg --bg-fill "$THEME_ASSETS/wallpapers/${MODE}.png" 2>/dev/null || true
  fi

  if command -v xrdb >/dev/null 2>&1; then
    xrdb -merge "$HOME_DIR/.Xresources" 2>/dev/null || true
  fi

  if pgrep -x openbox >/dev/null 2>&1; then
    openbox --reconfigure 2>/dev/null || true
  fi
fi
