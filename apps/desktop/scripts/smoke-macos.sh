#!/usr/bin/env bash
# Controlla gli artefatti macOS appena costruiti: il dmg si monta e contiene l'app, lo zip
# si estrae e contiene un'app della architettura attesa che dichiara il tipo di file .xmind,
# e l'app si avvia davvero: con XMAP_SMOKE_TEST=1 la UI deve montarsi e il processo uscire con 0.
#
#   bash apps/desktop/scripts/smoke-macos.sh <arm64|x64> <cartella release>
set -euo pipefail

arch="${1:?architettura attesa: arm64 o x64}"
release="${2:?cartella con dmg e zip}"
case "$arch" in
  arm64) expected_lipo=arm64 ;;
  x64) expected_lipo=x86_64 ;;
  *) echo "architettura non valida: $arch" >&2; exit 1 ;;
esac

dmg=$(ls "$release"/XMap-Studio-*-"$arch".dmg)
zip=$(ls "$release"/XMap-Studio-*-"$arch".zip)
work=$(mktemp -d)
mount="$work/dmg"
mkdir -p "$mount"
trap 'hdiutil detach "$mount" -quiet >/dev/null 2>&1 || true; rm -rf "$work"' EXIT

hdiutil attach -nobrowse -readonly -mountpoint "$mount" "$dmg" >/dev/null
test -d "$mount/XMap Studio.app"
echo "[smoke] dmg ok: $(basename "$dmg")"

ditto -x -k "$zip" "$work/zip"
app="$work/zip/XMap Studio.app"
bin="$app/Contents/MacOS/XMap Studio"
test -x "$bin"
lipo -archs "$bin" | grep -qw "$expected_lipo"
plutil -p "$app/Contents/Info.plist" | grep -q '"xmind"'
echo "[smoke] zip ok: architettura $expected_lipo, tipo .xmind dichiarato"

log="$work/smoke.log"
set +e
XMAP_SMOKE_TEST=1 "$bin" >"$log" 2>&1
code=$?
set -e
cat "$log"
if [ "$code" -ne 0 ] || ! grep -q XMAP_SMOKE_OK "$log"; then
  echo "[smoke] avvio fallito (uscita $code)" >&2
  exit 1
fi
echo "[smoke] avvio ok"
