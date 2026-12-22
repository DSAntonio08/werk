#!/bin/sh
set -eu

REPO="n8n-io/werk"
APPIMAGE_URL="https://github.com/$REPO/releases/latest/download/n8n-Werk-linux-x86_64.AppImage"
ICON_URL="https://raw.githubusercontent.com/$REPO/main/apps/desktop/resources/icon.png"

fail() {
  printf 'n8n Werk installer: %s\n' "$1" >&2
  exit 1
}

[ "$(uname -s)" = "Linux" ] || fail "This installer is for Linux only."
case "$(uname -m)" in
  x86_64|amd64) ;;
  *) fail "Unsupported architecture: $(uname -m). Only x86_64 is supported." ;;
esac
[ "$(id -u)" != 0 ] || fail "Run this installer as a regular user, not root."

download() {
  if command -v curl >/dev/null 2>&1; then
    curl -fsSL --retry 3 "$1" -o "$2"
  elif command -v wget >/dev/null 2>&1; then
    wget -qO "$2" "$1"
  else
    fail "Install curl or wget to download n8n Werk."
  fi
}

INSTALL_DIR="${N8N_WERK_INSTALL_DIR:-$HOME/.local/bin}"
XDG_DATA_HOME="${XDG_DATA_HOME:-$HOME/.local/share}"
DESKTOP_DIR="$XDG_DATA_HOME/applications"
ICON_DIR="$XDG_DATA_HOME/icons/hicolor/512x512/apps"
TARGET="$INSTALL_DIR/n8n-werk"

mkdir -p "$INSTALL_DIR" "$DESKTOP_DIR" "$ICON_DIR"

TMP_FILE="$(mktemp "$INSTALL_DIR/.n8n-werk.XXXXXX")"
cleanup() {
  rm -f "$TMP_FILE"
}
trap cleanup EXIT INT TERM

printf 'Downloading n8n Werk...\n'
download "$APPIMAGE_URL" "$TMP_FILE"
chmod 755 "$TMP_FILE"
mv -f "$TMP_FILE" "$TARGET"
trap - EXIT INT TERM

download "$ICON_URL" "$ICON_DIR/n8n-werk.png" 2>/dev/null || true

cat > "$DESKTOP_DIR/n8n-werk.desktop" <<EOF
[Desktop Entry]
Name=n8n Werk
Comment=An open-source agent workspace for work
Exec="$TARGET" %U
Icon=n8n-werk
Terminal=false
Type=Application
Categories=Development;
EOF

if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "$DESKTOP_DIR" 2>/dev/null || true
fi

printf 'Installed n8n Werk to %s\n' "$TARGET"
case ":${PATH:-}:" in
  *":$INSTALL_DIR:"*)
    printf 'Run "n8n-werk" or open n8n Werk from your app launcher.\n'
    ;;
  *)
    printf 'Open n8n Werk from your app launcher, or run: %s\n' "$TARGET"
    ;;
esac
