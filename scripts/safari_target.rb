# SPDX-License-Identifier: AGPL-3.0-only
# A hostless UI test bundle. Safari and the installed web app are the only
# applications under test. Never build or install the native School Manager.
require 'xcodeproj'

module SafariTarget
  NAME = 'SchoolWebTests'.freeze

  def self.configure(project)
    raise 'Expected a new UI test project' unless project.targets.empty?
    target = project.new_target(:ui_test_bundle, NAME, :ios, '16.4', nil, :swift)
    target.add_file_references([project.new_file(File.expand_path('SafariUITests.swift', __dir__))])
    target.build_configurations.each do |config|
      config.build_settings.merge!(
        'PRODUCT_NAME' => NAME,
        'PRODUCT_BUNDLE_IDENTIFIER' => 'com.xarber.schoolmanager.webtests',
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
    expected = {
      'GITHUB_ACTIONS' => 'true', 'RUNNER_ENVIRONMENT' => 'github-hosted',
      'GITHUB_REPOSITORY' => 'Xarber/school-manager', 'GITHUB_REF' => 'refs/heads/testing',
      'GITHUB_EVENT_NAME' => 'workflow_dispatch', 'APP_CHANNEL' => 'development',
      'APP_VARIANT' => 'development', 'EXPO_PUBLIC_API_URL' => 'https://school.invalid'
    }
    raise 'Manual testing workflow required' unless expected.all? { |key, value| ENV[key] == value }
    path = File.join(ENV.fetch('RUNNER_TEMP'), "#{NAME}.xcodeproj")
    raise 'Refusing to overwrite an existing project' if File.exist?(path)
    project = Xcodeproj::Project.new(path)
    scheme = configure(project)
    project.save
    scheme.save_as(project.path, NAME)
  end
end

SafariTarget.install if __FILE__ == $PROGRAM_NAME
