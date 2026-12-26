#!/usr/bin/env python3
"""Regression checks for the disposable simulator and emulator controller."""
# SPDX-License-Identifier: AGPL-3.0-only
from pathlib import Path
import plistlib
import subprocess
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from xml.etree import ElementTree

from device_previews import apple, choose_simulator, coordinates, create_emulator, installed_app, validate_runner


class PreviewTests(unittest.TestCase):
    def test_android_profile_is_visible_to_the_same_emulator(self):
        def sdk(command, env, **kwargs):
            folder = Path(env["ANDROID_AVD_HOME"])
            self.assertEqual(folder.parent, Path(env["ANDROID_USER_HOME"]))
            self.assertEqual(folder.parent, Path(env["ANDROID_EMULATOR_HOME"]))
            self.assertEqual(folder.parent.parent, Path(env["ANDROID_SDK_HOME"]))
            if command[-1] == "-list-avds":
                return subprocess.CompletedProcess(command, 0, stdout=b"SchoolandroidPhone\n")
            directory = command[command.index("-p") + 1]
            self.assertEqual(folder, directory.parent)
            directory.mkdir()
            (directory / "config.ini").touch()

        with TemporaryDirectory() as output, patch("device_previews.subprocess.run", sdk):
            name, _ = create_emulator(Path("sdk"), "androidPhone", "image", Path(output))
            self.assertEqual(name, "SchoolandroidPhone")
            with self.assertRaisesRegex(RuntimeError, "did not find SchoolandroidTablet"):
                create_emulator(Path("sdk"), "androidTablet", "image", Path(output))

    def test_device_access_needs_the_hosted_manual_workflow(self):
        env = {
            "GITHUB_ACTIONS": "true", "RUNNER_ENVIRONMENT": "github-hosted",
            "GITHUB_EVENT_NAME": "workflow_dispatch", "GITHUB_REF": "refs/heads/testing",
            "GITHUB_REPOSITORY": "Xarber/school-manager", "APP_CHANNEL": "development", "APP_VARIANT": "development",
        }
        for kind in ("iphone", "ipad", "androidPhone", "androidTablet"):
            validate_runner(env, kind)
        for key in env:
            with self.assertRaises(RuntimeError):
                validate_runner({**env, key: ""}, "iphone")
        with self.assertRaises(RuntimeError):
            validate_runner(env, "other")

    def test_timed_out_install_requires_an_exact_simulator_bundle(self):
        with TemporaryDirectory() as output:
            bundle = Path(output)
            installed = bundle / "installed"
            installed.mkdir()
            (bundle / "main.jsbundle").write_bytes(b"preview")

            def simctl(action, *args, timeout):
                if action == "install":
                    self.assertGreater(timeout, 120)
                    raise subprocess.TimeoutExpired(action, timeout)
                self.assertEqual((action, *args), ("get_app_container", "device", "com.xarber.schoolmanager", "app"))
                return str(installed).encode()

            info = {"CFBundleIdentifier": "com.xarber.schoolmanager", "CFBundleSupportedPlatforms": ["iPhoneSimulator"]}
            (installed / "Info.plist").write_bytes(plistlib.dumps(info))
            for invalid in (None, b"expired"):
                if invalid:
                    (installed / "main.jsbundle").write_bytes(invalid)
                with self.assertRaisesRegex(RuntimeError, "embedded bundle"):
                    installed_app(simctl, "device", bundle)
            (installed / "main.jsbundle").write_bytes(b"preview")
            installed_app(simctl, "device", bundle)
            info["CFBundleSupportedPlatforms"] = ["iPhoneOS"]
            (installed / "Info.plist").write_bytes(plistlib.dumps(info))
            with self.assertRaisesRegex(RuntimeError, "Unexpected simulator"):
                installed_app(simctl, "device", bundle)

    def test_shutdown_timeout_preserves_initial_failure(self):
        def simulate(_, tool, action, *args, **kwargs):
            self.assertEqual(tool, "simctl")
            if action == "list":
                return b'{"devices":{"test.iOS-26":[{"isAvailable":true,"name":"iPhone","udid":"test"}]}}'
            if action == "bootstatus":
                self.assertGreater(kwargs["timeout"], 360)
                return b""
            if action == "shutdown":
                raise subprocess.TimeoutExpired(action, 90)
            raise RuntimeError("installation failed")

        with patch("device_previews.run", simulate):
            with self.assertRaisesRegex(RuntimeError, "installation failed"):
                apple("iphone", Path("test.app"))

    def test_available_runtime_and_device_family(self):
        devices = {
            "test.iOS-19-9": [{"name": "iPhone Alpha", "isAvailable": True}],
            "test.iOS-19-10": [
                {"name": "iPhone Beta Max", "isAvailable": True}, {"name": "iPhone Beta", "isAvailable": True},
                {"name": "iPad Air", "isAvailable": True},
            ],
            "test.iOS-20-0": [{"name": "iPhone New", "isAvailable": False}],
            "test.tvOS-21-0": [{"name": "iPhone Extra", "isAvailable": True}],
        }
        self.assertEqual(choose_simulator(devices, "iPhone")["name"], "iPhone Beta")
        self.assertEqual(choose_simulator(devices, "iPad")["name"], "iPad Air")
        with self.assertRaises(RuntimeError):
            choose_simulator({}, "iPhone")

    def test_taps_require_an_actual_visible_control(self):
        def target(bounds):
            return coordinates(ElementTree.Element("node", bounds=bounds))

        self.assertEqual(target("[45,102][385,149]"), ("215", "125"))
        for bounds in ("[0,0][0,0]", "[25,96][5,95]", "[0,0]", "[]", ""):
            with self.assertRaises(ValueError):
                target(bounds)


if __name__ == "__main__":
    unittest.main()
