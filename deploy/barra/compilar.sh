#!/bin/bash
# Compila la app de la barra de menús. Uso: compilar.sh <carpeta de destino>
set -euo pipefail
aqui="$(cd "$(dirname "$0")" && pwd)"
app="${1:?Falta la carpeta de destino}/Productividad Barra.app"
rm -rf "$app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
swiftc -O -swift-version 5 -target "$(uname -m)-apple-macos14.0" \
  "$aqui/Nucleo.swift" "$aqui/Captura.swift" "$aqui/main.swift" -o "$app/Contents/MacOS/ProductividadBarra"
cp "$aqui/Info.plist" "$app/Contents/"

iconos="$(mktemp -d)/Icono.iconset"
mkdir "$iconos"
for n in 16 32 128 256 512; do
  sips -z $n $n "$aqui/../../frontend/public/icono-512.png" --out "$iconos/icon_${n}x${n}.png" >/dev/null
done
iconutil -c icns "$iconos" -o "$app/Contents/Resources/Icono.icns"
rm -r "$(dirname "$iconos")"
codesign --force --sign - "$app"
echo "$app"
