#!/usr/bin/env python3
"""Open retained testing packages on disposable hosted devices, without signing in."""
# SPDX-License-Identifier: AGPL-3.0-only
from __future__ import annotations

import json
import os
from pathlib import Path
import re
from tempfile import TemporaryDirectory

from android_guest import elapsed_ms, match_node, performance_sample
from device_previews import APP, PACKAGE, android, apple, coordinates, run, screen, validate_runner, wait_for
from native_packages import sha256
from simulator_ui import exercise


def retained_package(directory, env):
    """Tie the launch to the package and receipt saved by this job."""
    targets = {"apk": "androidPhone", "simulator": "iphone"}
    device = targets.get(env.get("FORMAT"))
    validate_runner(env, device)
    api = json.loads((APP / "constants/xcenter.json").read_text())["api"]
    if env.get("EXPO_PUBLIC_API_URL") != api:
        raise RuntimeError("Unexpected testing endpoint")

    revision = (directory / "revision.txt").read_text().strip()
    if not re.fullmatch("[a-f0-9]{40}", revision) or revision != env.get("GITHUB_SHA") or revision != env.get("BUILD_COMMIT"):
        raise RuntimeError("The package revision differs from this job")
    suffix = "android-test-key.apk" if device == "androidPhone" else "ios-simulator.app.zip"
    version = json.loads((APP / "package.json").read_text())["version"]
    name = f"SchoolManager-{version}-testing-{int(env['BUILD_NUMBER'])}-{revision[:12]}-{suffix}"
    package = directory / name
    fields = (directory / "SHA256SUMS").read_text().split()
    if (package.is_symlink() or not package.is_file() or len(fields) != 2 or fields[1] != name
            or fields[0] != sha256(package)):
        raise RuntimeError("The saved package does not match its checksum")
    return device, package


def android_home(adb):
    def shell(*args):
        return adb("shell", *args).decode().strip()

    if shell("getprop", "ro.kernel.qemu") != "1":
        raise RuntimeError("Expected the disposable Android emulator")
    shell("cmd", "connectivity", "airplane-mode", "enable")
    shell("svc", "wifi", "disable")

    def launch():
        if shell("settings", "get", "global", "airplane_mode_on") != "1":
            raise RuntimeError("Expected airplane mode before launch")
        result = shell("am", "start", "-W", "-n", PACKAGE + "/.MainActivity")
        print("APK first display (ms)", elapsed_ms(result), flush=True)
        return result

    def controls(*labels):
        # Wait for the page and its action in one window. Consecutive
        # Continue buttons otherwise let a slow phone skip an assertion.
        def ready():
            nodes = [node for node in screen(adb) if node.get("package") == PACKAGE]
            if match_node(nodes, "Live sample preview") is not None:
                raise RuntimeError("Expected an embedded tour image")
            if all(match_node(nodes, label) is not None for label in labels):
                return nodes
        return wait_for(ready, "Missing control on " + labels[0], 60)

    first = launch()
    for step, image, action in [(1, "Daily agenda", "Continue"), (2, "Calendar", "Back"),
                                (1, "Daily agenda", "Continue"), (2, "Calendar", "Continue"),
                                (3, "Scheduled exams", "Done")]:
        nodes = controls(f"Step {step} of 3", image, action)
        shell("input", "tap", *coordinates(match_node(nodes, action)))

    controls("Add subject")
    print("APK emulator sample", json.dumps(performance_sample(shell, PACKAGE, "Tour to Home", first)), flush=True)
    shell("am", "force-stop", PACKAGE)
    second = launch()
    if match_node(controls("Add subject"), "Skip") is not None:
        raise RuntimeError("Onboarding returned after completion")
    print("APK emulator sample", json.dumps(performance_sample(shell, PACKAGE, "Reopened Home", second)), flush=True)


def main():
    device, package = retained_package(APP / ".ci/artifacts", os.environ)
    if device == "androidPhone":
        android(device, package, launch_check=android_home)
    else:
        with TemporaryDirectory(dir=os.environ["RUNNER_TEMP"]) as destination:
            run("ditto", "-x", "-k", package, destination)
            bundle = Path(destination) / "SchoolManager.app"
            run("codesign", "--verify", "--deep", "--strict", bundle)
            apple(device, bundle, launch_check=lambda uid: exercise(uid, "StandaloneUITests", "testReopenGuestHome"))
    print("Verified testing package launch, all three tour steps and guest reopening on", device, flush=True)


if __name__ == "__main__":
    main()
