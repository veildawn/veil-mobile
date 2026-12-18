#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "${BASH_SOURCE[0]}")/.."
root="$PWD"
: "${VEIL_MACOS_DIR:?Set VEIL_MACOS_DIR to the local Mac checkout implementing the approved phone protocol.}"
mac="$(cd "$VEIL_MACOS_DIR" && pwd -P)"
vp="$mac/Packages/VeilKit/Sources/VeilProtocol"
module="$root/modules/veil-host-transport/ios"
generated="$vp/Generated"
for file in MobilePairingWire.swift MobileRelayConfiguration.swift TypeID.swift ProtocolInfo.swift; do
  [[ -f "$vp/$file" ]] || { echo "Missing host protocol source: $file" >&2; exit 1; }
done
[[ -f "$generated/remote_access.pb.swift" && -f "$generated/Operations.swift" ]] ||
  { echo 'The selected host does not contain the supported phone pairing branch.' >&2; exit 1; }
grep -q 'phoneLink.begin' "$generated/Operations.swift" ||
  { echo 'The selected Mac generated protocol does not describe phone pairing.' >&2; exit 1; }

tmp="$(mktemp -d "${TMPDIR:-/tmp}/veil-native.XXXXXXXX")"
trap 'rm -rf -- "$tmp"' EXIT
ref='v1.2.0'
digest='4a97b06ecb1d418e17a96a45b6c7e5d063a12a6dfb6600389a7b5b2ae21ae18a'
source_digest='63fbfbc1a1761165d192682ca0aff360abdfcad805449017a0c7f508754993ca'
upstream='https://github.com/n0-computer/iroh-ffi'
curl --fail --silent --show-error --location \
  "$upstream/releases/download/$ref/IrohLib.xcframework.zip" -o "$tmp/Iroh.zip"
printf '%s  %s\n' "$digest" "$tmp/Iroh.zip" | shasum -a 256 -c -
curl --fail --silent --show-error --location \
  "https://raw.githubusercontent.com/n0-computer/iroh-ffi/$ref/IrohLib/Sources/IrohLib/IrohLib.swift" -o "$tmp/IrohLib.swift"
printf '%s  %s\n' "$source_digest" "$tmp/IrohLib.swift" | shasum -a 256 -c -
ditto -x -k "$tmp/Iroh.zip" "$tmp/expanded"
framework="$tmp/expanded/Iroh.xcframework"
if [[ ! -f "$framework/Info.plist" ]]; then
  echo 'The pinned Swift binding archive layout changed.' >&2; exit 1
fi
[[ -f "$framework/ios-arm64/libiroh_ffi.a" && -f "$framework/ios-arm64_x86_64-simulator/libiroh_ffi.a" ]] ||
  { echo 'Missing device or simulator iOS binding.' >&2; exit 1; }

node scripts/sync-timeline-copy.mjs
mkdir -p "$module/Generated" "$module/Vendor"
cp "$generated"/*.swift "$module/Generated/"
cp "$vp"/{MobilePairingWire,MobileRelayConfiguration,ProtocolInfo,TypeID,ErrorCodes}.swift "$module/Generated/"
cp "$tmp/IrohLib.swift" "$module/Vendor/IrohLib.swift"
ditto "$framework" "$module/Vendor/Iroh.xcframework"
echo 'Prepared the checked iroh v1.2.0 asset and matching Mac VP schema for an iOS development build.'
