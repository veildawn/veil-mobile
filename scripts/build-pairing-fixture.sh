#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
: "${VEIL_MACOS_DIR:?Set VEIL_MACOS_DIR to the local Mac pairing branch.}"
mobile="$PWD"
host="$(cd "$VEIL_MACOS_DIR" && pwd -P)"
output="$mobile/.expo/pairing-fixture"
vendor="$mobile/modules/veil-host-transport/ios/Vendor"
ffi="$vendor/Iroh.xcframework/macos-arm64"
[[ "$(uname -m)" == arm64 && -f "$ffi/libiroh_ffi.a" && -f "$vendor/IrohLib.swift" ]] || {
  echo 'Run npm run native:prepare on Apple Silicon before building the fixture.' >&2
  exit 1
}
mkdir -p "$output"
# This workspace's SwiftPM Xcode build emits the host linking object set in
# .build/out. Build the test target to make the existing fixture list available.
(cd "$host" && swift test --filter MobilePairingStateTests --only-use-versions-from-resolved-file -j 2)
products="$host/.build/out/Products/Debug"
intermediates="$host/.build/out/Intermediates.noindex"
list="$intermediates/Veil.build/Debug/VeilHostServicesTests-p.build/Objects-normal/arm64/VeilHostServicesTests.LinkFileList"
[[ -f "$list" ]] || { echo "The SwiftPM/Xcode version did not emit $list" >&2; exit 1; }
# The exact linked .o set deliberately excludes unrelated host test logic.
objects=()
while IFS= read -r obj; do objects+=("$obj"); done < <(
  python3 - "$list" "$products" <<'PY'
import pathlib, shlex, sys
roots = shlex.split(pathlib.Path(sys.argv[1]).read_text())
print("\n".join(p for p in roots if p.startswith(sys.argv[2] + "/") and not p.endswith("/VeilTestSupport.o")))
PY
)
[[ ${#objects[@]} -gt 0 ]]
sdk="$(xcrun --sdk macosx --show-sdk-path)"
xcrun swiftc -swift-version 5 -sdk "$sdk" -target arm64-apple-macos14.5 -I "$ffi/Headers" \
  -module-name VeilIrohBinding -parse-as-library -emit-object -emit-module \
  -emit-module-path "$output/VeilIrohBinding.swiftmodule" -o "$output/VeilIrohBinding.o" "$vendor/IrohLib.swift"
xcrun swiftc -swift-version 6 -sdk "$sdk" -target arm64-apple-macos14.5 \
  -F "$products" -framework llama -Xlinker -rpath -Xlinker "$products" \
  -I "$products" -I "$output" -I "$ffi/Headers" \
  -I "$host/.build/checkouts/GRDB.swift/Sources/GRDBSQLite" -I "$host/.build/checkouts/zstd/lib" \
  -Xcc "-fmodule-map-file=$intermediates/GeneratedModuleMaps/CVeilPTY.modulemap" \
  -Xcc "-fmodule-map-file=$intermediates/GeneratedModuleMaps/CVeilFile.modulemap" \
  -L "$ffi" -liroh_ffi -lsqlite3 -framework Security -framework SystemConfiguration -framework Network \
  -framework CoreWLAN -parse-as-library "$mobile/modules/veil-host-transport/ios/PhoneTransport.swift" \
  "$mobile/scripts/PairingLoopback.swift" "$output/VeilIrohBinding.o" "${objects[@]}" -o "$output/paired-host-phone"
echo "Built $output/paired-host-phone. Pass the absolute path of an iroh 1.7-compatible veil-link executable."
