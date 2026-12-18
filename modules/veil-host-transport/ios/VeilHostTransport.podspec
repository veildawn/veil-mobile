Pod::Spec.new do |s|
  s.name = 'VeilHostTransport'
  s.version = '0.1.0'
  s.summary = 'Local-device Veil pairing and restricted VP calls'
  s.homepage = 'https://github.com/veildawn/veil-macos'
  s.license = { :type => 'Proprietary' }
  s.author = 'Veil'
  s.platforms = { :ios => '17.5' }
  s.source = { :path => '.' }
  s.static_framework = true
  s.source_files = '*.swift', 'Generated/*.swift'
  s.dependency 'VeilIrohBinding', '1.2.0'
  s.dependency 'ExpoModulesCore'
  s.dependency 'SwiftProtobuf', '1.41.0'
  s.frameworks = 'Security', 'Network', 'SystemConfiguration'
  s.swift_version = '6.0'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }

  if !File.exist?(File.join(__dir__, 'Generated', 'Operations.swift'))
    raise 'Missing Veil host SDK. Run VEIL_MACOS_DIR=/absolute/path/to/the-pairing-branch npm run native:prepare.'
  end
end
