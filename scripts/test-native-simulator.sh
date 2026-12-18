#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "${BASH_SOURCE[0]}")/.."
: "${VEIL_MACOS_DIR:?Set VEIL_MACOS_DIR to the local Mac pairing branch.}"
: "${VEIL_LINK:?Set VEIL_LINK to the absolute path of the matching locally built Rust sidecar.}"
: "${VEIL_SIM_RUNTIME:=com.apple.CoreSimulator.SimRuntime.iOS-26-5}"
: "${VEIL_SIM_DEVICE:=com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro}"
mobile="$PWD"
host="$(cd "$VEIL_MACOS_DIR" && pwd -P)"
native="$mobile/modules/veil-host-transport/ios"
vendor="$native/Vendor/Iroh.xcframework/ios-arm64_x86_64-simulator"
host_fixture="$mobile/.expo/pairing-fixture/paired-host-phone"
[[ "$VEIL_LINK" = /* && -x "$VEIL_LINK" && -x "$host_fixture" ]] || {
  echo 'Prepare the vendor dependencies and run bash scripts/build-pairing-fixture.sh first.' >&2
  exit 1
}
[[ -d "$vendor/Headers" && -f "$native/Vendor/IrohLib.swift" && -f "$native/Generated/ProtocolInfo.swift" ]]
b="$(mktemp -d "/tmp/veil-ios-probe.XXXXXX")"
sim=""
fixture=""
host_pid=""
cleanup() {
  if [[ -n "$fixture" && -d "$fixture" ]]; then
    touch "$fixture/stop" || true
    if [[ -n "$host_pid" ]]; then wait "$host_pid" || true; fi
    # The host fixture directory contains only synthetic test artifacts.
    for file in invite approve pending-device access stop; do rm -f "$fixture/$file"; done
    rmdir "$fixture" 2>/dev/null || true
  fi
  if [[ -n "$sim" ]]; then
    xcrun simctl shutdown "$sim" >/dev/null 2>&1 || true
    xcrun simctl delete "$sim" >/dev/null 2>&1 || true
  fi
  # Only the private temporary compile directory created by this invocation.
  rm -rf -- "$b"
}
trap cleanup EXIT
app="$b/VeilPairingProbe.app"
bundle=com.veildawn.veil.PairingProbe
mkdir -p "$app"
cat > "$app/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>VeilPairingProbe</string>
<key>CFBundleIdentifier</key><string>com.veildawn.veil.PairingProbe</string>
<key>CFBundleName</key><string>Veil Pairing Probe</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>1.0</string>
<key>CFBundleVersion</key><string>1</string>
<key>MinimumOSVersion</key><string>17.5</string>
<key>CFBundleSupportedPlatforms</key><array><string>iPhoneSimulator</string></array>
<key>UIDeviceFamily</key><array><integer>1</integer></array>
<key>NSLocalNetworkUsageDescription</key><string>Checks pairing with the isolated Mac test host.</string>
<key>UILaunchScreen</key><dict/>
</dict></plist>
PLIST
cat > "$b/Simulated.xcent" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>application-identifier</key><string>VEILQAFIXT.com.veildawn.veil.PairingProbe</string>
<key>keychain-access-groups</key><array><string>VEILQAFIXT.com.veildawn.veil.PairingProbe</string></array>
</dict></plist>
PLIST
sdk="$(xcrun --sdk iphonesimulator --show-sdk-path)"
sp="$host/.build/checkouts/swift-protobuf/Sources/SwiftProtobuf"
target=arm64-apple-ios17.5-simulator
xcrun --sdk iphonesimulator swiftc -sdk "$sdk" -target "$target" -swift-version 5 \
  -module-name VeilIrohBinding -parse-as-library -I "$vendor/Headers" -emit-object -emit-module \
  -emit-module-path "$b/VeilIrohBinding.swiftmodule" -o "$b/VeilIrohBinding.o" "$native/Vendor/IrohLib.swift"
xcrun --sdk iphonesimulator swiftc -sdk "$sdk" -target "$target" -swift-version 5 \
  -package-name SwiftProtobuf -module-name SwiftProtobuf -parse-as-library -whole-module-optimization \
  -emit-object -emit-module -emit-module-path "$b/SwiftProtobuf.swiftmodule" -o "$b/SwiftProtobuf.o" "$sp"/*.swift
# Xcode normally embeds simulator-only app entitlements here. The probe is not
# signed with a personal development team and cannot be installed on hardware.
xcrun --sdk iphonesimulator swiftc -sdk "$sdk" -target "$target" -swift-version 6 \
  -I "$b" -I "$vendor/Headers" -module-name VeilPairingProbe -parse-as-library -whole-module-optimization \
  -L "$vendor" -liroh_ffi -framework Security -framework Network -framework SystemConfiguration \
  -Xlinker -sectcreate -Xlinker __TEXT -Xlinker __entitlements -Xlinker "$b/Simulated.xcent" \
  "$b/VeilIrohBinding.o" "$b/SwiftProtobuf.o" "$mobile/scripts/NativeSimulatorProbe.swift" \
  "$native/PhoneTransport.swift" "$native"/Generated/*.swift -o "$app/VeilPairingProbe"
codesign --force --sign - --generate-entitlement-der "$app"
xcrun vtool -show-build "$app/VeilPairingProbe"
sim="$(xcrun simctl create "Veil Pairing Fixture $(uuidgen | cut -c1-8)" "$VEIL_SIM_DEVICE" "$VEIL_SIM_RUNTIME")"
xcrun simctl boot "$sim"
xcrun simctl bootstatus "$sim" -b
xcrun simctl install "$sim" "$app"
sandbox="$(xcrun simctl get_app_container "$sim" "$bundle" data)"
proof="$sandbox/Documents/fixture"
mkdir -p "$proof"
fixture="/tmp/veil-simulator-$(uuidgen | cut -c1-8)"
VEIL_TEST_REQUESTS=1 "$host_fixture" "$VEIL_LINK" --simulator "$fixture" > "$b/fixture.log" 2>&1 &
host_pid=$!
for j in {1..100}; do [[ -s "$fixture/invite" ]] && break; sleep 0.1; done
if [[ ! -s "$fixture/invite" ]]; then echo 'Local host fixture did not start.' >&2; cat "$b/fixture.log" >&2; exit 1; fi
install -m 600 "$fixture/invite" "$proof/invite"
SIMCTL_CHILD_VEIL_FIXTURE_DIR="$proof" xcrun simctl launch "$sim" "$bundle"
for j in {1..240}; do
  if [[ -s "$proof/access" && ! -f "$fixture/access" ]]; then
    mv "$proof/access" "$fixture/access"
  fi
  if [[ -s "$proof/result" ]]; then cat "$proof/result"; echo; grep -q '^Passed:' "$proof/result"; exit; fi
  if [[ -s "$proof/phone-fingerprint" && -s "$fixture/pending-device" && ! -f "$proof/checked" ]]; then
    cmp -s "$proof/phone-fingerprint" "$fixture/pending-device" || { echo 'Device fingerprint mismatch.' >&2; exit 1; }
    install -m 600 "$proof/phone-fingerprint" "$fixture/approve"
    touch "$proof/checked"
    rm -f "$proof/invite"
  fi
  sleep 0.2
done
echo 'The isolated simulator test timed out.' >&2
exit 1
