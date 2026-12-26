# SPDX-License-Identifier: AGPL-3.0-only
# Create a test target only in the manual runner's disposable prebuild.
require 'json'
require 'xcodeproj'

module GuestTarget
  NAME = 'SchoolManagerGuest'.freeze
  FILE = '../../scripts/GuestUITests.swift'.freeze

  def self.configure(project)
    host = project.targets.find { |target| target.name == 'SchoolManager' && target.product_type == 'com.apple.product-type.application' }
    raise 'School Manager application target missing' unless host
    raise 'Guest target already exists' if project.targets.any? { |target| target.name == NAME }

    target = project.new_target(:ui_test_bundle, NAME, :ios, '16.4', nil, :swift)
    target.add_dependency(host)
    target.add_file_references([project.new_file(FILE)])
    target.build_configurations.each do |config|
      config.build_settings.merge!(
        # Xcodeproj sets the .xctest reference but doesn't supply the bundle's build setting.
        'PRODUCT_NAME' => NAME,
        'PRODUCT_BUNDLE_IDENTIFIER' => 'com.xarber.schoolmanager.guesttests',
        'TEST_TARGET_NAME' => host.name,
        'GENERATE_INFOPLIST_FILE' => 'YES',
        'SWIFT_VERSION' => '6.0',
        'SUPPORTED_PLATFORMS' => 'iphonesimulator',
        'TARGETED_DEVICE_FAMILY' => '1,2',
        'CODE_SIGN_IDENTITY' => '-',
        'SKIP_INSTALL' => 'YES'
      )
    end
    attributes = project.root_object.attributes['TargetAttributes'] ||= {}
    attributes[target.uuid] = { 'TestTargetID' => host.uuid }
    scheme = Xcodeproj::XCScheme.new
    scheme.configure_with_targets(host, target, launch_target: true)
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
    raise 'Expected interactive testing workflow' unless expected.all? { |key, value| ENV[key] == value }
    app = File.expand_path('../app', __dir__)
    config = JSON.parse(File.read(File.join(app, 'app.json'))).fetch('expo')
    raise 'Unexpected checkout' unless config.dig('extra', 'captureTarget') == 'guest-ios' &&
                                      config.dig('updates', 'enabled') == false &&
                                      config.dig('ios', 'bundleIdentifier') == 'com.xarber.schoolmanager'
    project = Xcodeproj::Project.open(File.join(app, 'ios/SchoolManager.xcodeproj'))
    scheme = configure(project)
    project.save
    saved = Xcodeproj::Project.open(project.path).targets.find { |target| target.name == NAME }
    unless saved && saved.product_reference.path == "#{NAME}.xctest" &&
           saved.build_configurations.all? { |config| config.build_settings['PRODUCT_NAME'] == NAME }
      raise 'Missing UI test bundle name in the saved project'
    end
    scheme.save_as(project.path, NAME)
  end
end

GuestTarget.install if __FILE__ == $PROGRAM_NAME
