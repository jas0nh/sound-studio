#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .local/soundfonts
dest=".local/soundfonts/FluidR3_GM.sf2"
font_hash="74594e8f4250680adf590507a306655a299935343583256f3b722c48a1bc1cb0"
if [[ -f "$dest" ]] && printf '%s  %s\n' "$font_hash" "$dest" | shasum -a 256 -c -; then echo "FluidR3 GM already verified"; exit 0; fi
tmp="$(mktemp -d "${TMPDIR:-/tmp}/sound-studio-fluid.XXXXXX")"
trap 'rm -rf "$tmp"' EXIT
curl -fL --connect-timeout 10 --max-time 240 -o "$tmp/fluid.deb" 'https://deb.debian.org/debian/pool/main/f/fluid-soundfont/fluid-soundfont-gm_3.1-6_all.deb'
(cd "$tmp"; printf '%s  %s\n' '9965fbcc6acee17d6f72b685d28c7f968ec64eba14645445b476d5c6cc2eee4c' fluid.deb | shasum -a 256 -c -; ar -x fluid.deb)
tar -xOf "$tmp/data.tar.xz" ./usr/share/sounds/sf2/FluidR3_GM.sf2 > "$tmp/FluidR3_GM.sf2"
printf '%s  %s\n' "$font_hash" "$tmp/FluidR3_GM.sf2" | shasum -a 256 -c -
tar -xOf "$tmp/data.tar.xz" ./usr/share/doc/fluid-soundfont-gm/copyright > "$tmp/LICENSE.txt"
mv "$tmp/FluidR3_GM.sf2" "$dest"
mv "$tmp/LICENSE.txt" .local/soundfonts/FluidR3-LICENSE.txt
echo "Verified FluidR3 GM installed"
