#!/bin/sh
# Run locally as the capture user. Does not authorize sharing or change power settings.
set -eu
[ "$(uname -s)" = Darwin ] || { echo 'Requires macOS and Xcode Command Line Tools' >&2; exit 1; }
[ "$(id -u)" != 0 ] || { echo 'Do not build as root' >&2; exit 1; }
umask 077
dest="$HOME/.local/share/paseo-screen-relay/0.2.0/viewer"
mkdir -p "$dest"
tmp=$(mktemp -d "$dest/.virtual-build.XXXXXX")
trap 'rm -rf "$tmp"' EXIT
/usr/bin/xcrun clang -Wall -Werror -fobjc-arc -framework Foundation -framework CoreGraphics "$(dirname "$0")/mac-virtual-display.m" -o "$tmp/helper"
mv -f "$tmp/helper" "$dest/mac-virtual-display"
echo "Installed $dest/mac-virtual-display (sharing settings unchanged)"
