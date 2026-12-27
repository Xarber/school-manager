# SPDX-License-Identifier: AGPL-3.0-only
# A hostless UI test bundle. The simulator controller selects one test
# and manages the isolated preview installation separately.
require 'xcodeproj'
require 'json'

module SimulatorTarget
  NAME = 'SchoolPreviewTests'.freeze

  def self.configure(project, sources)
    raise 'Expected a new UI test project' unless project.targets.empty?
    target = project.new_target(:ui_test_bundle, NAME, :ios, '16.4', nil, :swift)
    sources.each do |source|
      target.add_file_references([project.new_file(File.expand_path(source, __dir__))])
    end
    target.build_configurations.each do |config|
      config.build_settings.merge!(
        'PRODUCT_NAME' => NAME,
        'PRODUCT_BUNDLE_IDENTIFIER' => 'com.xarber.schoolmanager.previewtests',
        'GENERATE_INFOPLIST_FILE' => 'YES',
        'SWIFT_VERSION' => '6.0',
        'SUPPORTED_PLATFORMS' => 'iphonesimulator',
        'TARGETED_DEVICE_FAMILY' => '1,2',
        'CODE_SIGN_IDENTITY' => '-',
        'SKIP_INSTALL' => 'YES'
      )
    end
    scheme = Xcodeproj::XCScheme.new
    scheme.add_build_target(target, false)
    scheme.add_test_target(target)
    scheme.test_action.build_configuration = 'Release'
    scheme
  end

  def self.install
    standalone = ENV['FORMAT'] == 'simulator'
    endpoint = JSON.parse(File.read(File.expand_path('../app/constants/xcenter.json', __dir__))).fetch('api')
    expected = {
      'GITHUB_ACTIONS' => 'true', 'RUNNER_ENVIRONMENT' => 'github-hosted',
      'GITHUB_REPOSITORY' => 'Xarber/school-manager', 'GITHUB_REF' => 'refs/heads/testing',
      'GITHUB_EVENT_NAME' => 'workflow_dispatch', 'APP_CHANNEL' => 'development',
      'APP_VARIANT' => 'development', 'EXPO_PUBLIC_API_URL' => standalone ? endpoint : 'https://school.invalid'
    }
    raise 'Manual testing workflow required' unless expected.all? { |key, value| ENV[key] == value }
    path = File.join(ENV.fetch('RUNNER_TEMP'), "#{NAME}.xcodeproj")
    raise 'Refusing to overwrite an existing project' if File.exist?(path)
    project = Xcodeproj::Project.new(path)
    sources = standalone ? ['StandaloneUITests.swift'] : ['SafariUITests.swift', 'IconUITests.swift']
    scheme = configure(project, sources)
    project.save
    scheme.save_as(project.path, NAME)
  end
end

SimulatorTarget.install if __FILE__ == $PROGRAM_NAME
