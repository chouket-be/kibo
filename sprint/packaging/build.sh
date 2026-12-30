#!/bin/bash
# Builds the Sprint application for macOS, Windows and Linux, from a Linux machine.
set -euo pipefail
cd "$(dirname "$0")/.."
SIGNER=apple-codesign-0.29.0-x86_64-unknown-linux-musl
SIGNER_SHA=dbe85cedd8ee4217b64e9a0e4c2aef92ab8bcaaa41f20bde99781ff02e600002

npm run typecheck
npm test
npm run build

mkdir -p build/cache
if [ ! -x "build/cache/$SIGNER/rcodesign" ]; then
  curl -fsSL "https://github.com/indygreg/apple-platform-rs/releases/download/apple-codesign%2F0.29.0/$SIGNER.tar.gz" -o "build/cache/$SIGNER.tar.gz"
  echo "$SIGNER_SHA  build/cache/$SIGNER.tar.gz" | sha256sum -c -
  tar -xzf "build/cache/$SIGNER.tar.gz" -C build/cache
fi

rm -rf build/dist
npx electron-builder --mac --win --linux --publish never

# What is handed over: the application and its notice, one archive per kind of Mac
google-chrome --headless=new --disable-gpu --no-pdf-header-footer --print-to-pdf=build/dist/Lisez-moi.pdf "file://$PWD/packaging/lisez-moi.html" 2>/dev/null
(cd build/dist && for arch in arm64 x64; do zip -qj "Sprint-mac-$arch.zip" Lisez-moi.pdf; done)
ls -lh build/dist/*.zip build/dist/*.deb build/dist/*.AppImage
