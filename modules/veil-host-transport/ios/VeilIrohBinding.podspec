Pod::Spec.new do |s|
  s.name = 'VeilIrohBinding'
  s.version = '1.2.0'
  s.summary = 'Pinned upstream iroh Swift language bindings'
  s.homepage = 'https://github.com/n0-computer/iroh-ffi'
  s.license = { :type => 'MIT OR Apache-2.0' }
  s.author = 'n0-computer'
  s.platforms = { :ios => '17.5' }
  s.source = { :path => '.' }
  s.static_framework = true
  s.source_files = 'Vendor/IrohLib.swift'
  s.vendored_frameworks = 'Vendor/Iroh.xcframework'
  s.frameworks = 'SystemConfiguration', 'Network'
  # The exact upstream binary release builds its UniFFI Swift code in Swift 5.
  # Keep this in a separate module so the app's bridge builds in Swift 6.
  s.swift_version = '5.0'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }

  if !File.exist?(File.join(__dir__, 'Vendor', 'Iroh.xcframework', 'Info.plist'))
    raise 'Missing iroh binding. Run VEIL_MACOS_DIR=/path/to/the-pairing-branch npm run native:prepare.'
  end
end
