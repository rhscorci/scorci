FROM debian:trixie AS desktop

ARG AGENT_BROWSER_VERSION=latest
ARG AGENT_DESKTOP_VERSION=v1.3.1

ENV DEBIAN_FRONTEND=noninteractive \
    DISPLAY=:99 \
    HOME=/home/agent \
    LANG=C.UTF-8 \
    LC_ALL=C.UTF-8 \
    XDG_RUNTIME_DIR=/tmp/runtime-agent \
    ACCESSIBILITY_ENABLED=1 \
    GTK_MODULES=gail:atk-bridge \
    QT_ACCESSIBILITY=1 \
    NO_AT_BRIDGE=0 \
    AGENT_BROWSER_NO_XVFB=1 \
    QT_QUICK_BACKEND=software \
    QT_QPA_PLATFORM=xcb \
    LIBGL_ALWAYS_SOFTWARE=1 \
    MISE_DATA_DIR=/home/agent/.local/share/mise \
    MISE_CONFIG_DIR=/home/agent/.config/mise \
    MISE_CACHE_DIR=/home/agent/.cache/mise \
    MISE_YES=1 \
    PATH=/home/agent/.local/share/mise/shims:/home/agent/.local/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

RUN printf 'Types: deb\nURIs: http://deb.debian.org/debian\nSuites: trixie-backports\nComponents: main\nSigned-By: /usr/share/keyrings/debian-archive-keyring.gpg\n' \
    > /etc/apt/sources.list.d/trixie-backports.sources

RUN apt-get update && apt-get install -y --no-install-recommends \
    at-spi2-core \
    bzip2 \
    ca-certificates \
    curl \
    dbus \
    dbus-x11 \
    feh \
    fonts-dejavu-core \
    fonts-inter \
    fonts-jetbrains-mono \
    fonts-liberation \
    fonts-noto-color-emoji \
    git \
    gsettings-desktop-schemas \
    imagemagick \
    jq \
    libasound2t64 \
    libatk-bridge2.0-0t64 \
    libatk1.0-0t64 \
    libcairo2 \
    libcups2t64 \
    libdrm2 \
    libgbm1 \
    libglib2.0-bin \
    libnspr4 \
    libnss3 \
    libpango-1.0-0 \
    libqt6svg6 \
    libxcomposite1 \
    libxdamage1 \
    libxfixes3 \
    libxkbcommon0 \
    libxrandr2 \
    libxshmfence1 \
    novnc \
    openbox \
    papirus-icon-theme \
    pcmanfm \
    procps \
    python3 \
    python3-pil \
    qml6-module-qtquick \
    qml6-module-qtquick-layouts \
    qml6-module-qtquick-window \
    qt6-svg-plugins \
    scrot \
    tar \
    unzip \
    websockify \
    x11-xserver-utils \
    x11vnc \
    xdotool \
    xfce4-terminal \
    xterm \
    xvfb \
    xz-utils \
    zstd \
  && apt-get install -y --no-install-recommends -t trixie-backports quickshell \
  && rm -rf /var/lib/apt/lists/*

RUN set -eux; \
  arch="$(dpkg --print-architecture)"; \
  case "$arch" in \
    amd64) ab_arch="x64"; ad_target="x86_64-unknown-linux-gnu" ;; \
    arm64) ab_arch="arm64"; ad_target="aarch64-unknown-linux-gnu" ;; \
    *) echo "Unsupported architecture: $arch" >&2; exit 1 ;; \
  esac; \
  if [ "$AGENT_BROWSER_VERSION" = "latest" ]; then \
    ab_url="https://github.com/vercel-labs/agent-browser/releases/latest/download/agent-browser-linux-${ab_arch}"; \
  else \
    ab_url="https://github.com/vercel-labs/agent-browser/releases/download/${AGENT_BROWSER_VERSION}/agent-browser-linux-${ab_arch}"; \
  fi; \
  curl -fsSL "$ab_url" -o /usr/local/bin/agent-browser; \
  chmod +x /usr/local/bin/agent-browser; \
  tmpdir="$(mktemp -d)"; \
  ad_url="https://github.com/vercel-labs/agent-desktop/releases/download/${AGENT_DESKTOP_VERSION}/agent-desktop-${AGENT_DESKTOP_VERSION}-${ad_target}.tar.gz"; \
  curl -fsSL "$ad_url" -o "$tmpdir/agent-desktop.tar.gz"; \
  mkdir -p "$tmpdir/extract"; \
  tar -xzf "$tmpdir/agent-desktop.tar.gz" -C "$tmpdir/extract"; \
  find "$tmpdir/extract" -type f \( -perm -0100 -o -name 'agent-desktop*' \) -exec install -m 0755 {} /usr/local/bin/ \;; \
  test -x /usr/local/bin/agent-desktop; \
  rm -rf "$tmpdir"

RUN useradd -m -s /bin/bash agent \
  && mkdir -p /home/agent/workspace /home/agent/notes /home/agent/.config/openbox /home/agent/.config/chromium /home/agent/.config/mise /home/agent/.local/share/mise /home/agent/.local/bin /home/agent/.cache/mise \
  && printf '\nexport PATH="$HOME/.local/share/mise/shims:$HOME/.local/bin:$PATH"\n[ -f /tmp/scorci-session.env ] && . /tmp/scorci-session.env\nif [ -x /usr/local/bin/mise ]; then eval "$(/usr/local/bin/mise activate bash)"; fi\n' >> /home/agent/.bashrc \
  && printf '\nexport PATH="$HOME/.local/share/mise/shims:$HOME/.local/bin:$PATH"\n' >> /home/agent/.profile \
  && chown -R agent:agent /home/agent

RUN set -eux; \
  curl -fsSL https://mise.run | MISE_INSTALL_PATH=/usr/local/bin/mise sh; \
  chmod +x /usr/local/bin/mise; \
  /usr/local/bin/mise --version

RUN set -eux; \
  arch="$(dpkg --print-architecture)"; \
  case "$arch" in \
    amd64) \
      curl -fsSL "https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb" -o /tmp/google-chrome.deb; \
      apt-get update; \
      apt-get install -y --no-install-recommends /tmp/google-chrome.deb; \
      rm -f /tmp/google-chrome.deb; \
      rm -rf /var/lib/apt/lists/*; \
      chrome_bin="/usr/bin/google-chrome-stable"; \
      ;; \
    arm64) \
      apt-get update; \
      apt-get install -y --no-install-recommends chromium; \
      rm -rf /var/lib/apt/lists/*; \
      chrome_bin="/usr/bin/chromium"; \
      ;; \
    *) \
      echo "Unsupported architecture: $arch" >&2; \
      exit 1; \
      ;; \
  esac; \
  test -x "$chrome_bin"; \
  ln -sf "$chrome_bin" /usr/local/bin/scorci-chrome; \
  /usr/local/bin/agent-browser --version; \
  /usr/local/bin/agent-desktop --version; \
  /usr/local/bin/scorci-chrome --version; \
  quickshell --version || true

COPY theme/generate-wallpapers.py /usr/share/scorci/generate-wallpapers.py
COPY theme/gtk /usr/share/scorci/gtk
COPY theme/terminal /usr/share/scorci/terminal
COPY theme/openbox/rc.xml /usr/share/scorci/openbox/rc.xml
COPY theme/openbox/menu.xml /usr/share/scorci/openbox/menu.xml
COPY theme/openbox/scorci-paper /usr/share/themes/scorci-paper
COPY theme/openbox/scorci-ink /usr/share/themes/scorci-ink
COPY theme/quickshell /etc/scorci/quickshell
COPY theme/scorci-theme.sh /usr/local/bin/scorci-theme
COPY mise/config.toml /usr/share/scorci/mise/config.toml
COPY ensure-browser.sh /usr/local/bin/scorci-ensure-browser
COPY start-desktop.sh /usr/local/bin/start-desktop.sh

RUN chmod +x /usr/local/bin/scorci-theme /usr/local/bin/scorci-ensure-browser /usr/local/bin/start-desktop.sh \
  && python3 /usr/share/scorci/generate-wallpapers.py /usr/share/scorci/wallpapers \
  && cp /usr/share/scorci/openbox/rc.xml /home/agent/.config/openbox/rc.xml \
  && cp /usr/share/scorci/openbox/menu.xml /home/agent/.config/openbox/menu.xml \
  && cp /usr/share/scorci/mise/config.toml /home/agent/.config/mise/config.toml \
  && chown -R agent:agent /home/agent \
  && su - agent -c "/usr/local/bin/scorci-theme paper" \
  && su - agent -c "mise trust --all && mise install && mise reshim && node --version && pnpm --version && bun --version && glow --version && uv --version && rg --version"

WORKDIR /home/agent/workspace

EXPOSE 6080

CMD ["/usr/local/bin/start-desktop.sh"]

FROM desktop AS microsandbox
ENV SCORCI_GUEST=microsandbox
USER root

# Stay last so `docker build` and `e2b template create` publish the agent image, with no SCORCI_GUEST.
FROM desktop AS e2b
USER agent
