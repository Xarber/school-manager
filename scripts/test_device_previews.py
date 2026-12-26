#!/usr/bin/env python3
"""Regression checks for the disposable simulator and emulator controller."""
# SPDX-License-Identifier: AGPL-3.0-only
import unittest
from xml.etree import ElementTree

from device_previews import choose_simulator, coordinates, validate_runner


class PreviewTests(unittest.TestCase):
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
