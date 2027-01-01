#!/usr/bin/env python3
"""Open retained testing packages on disposable hosted devices, without signing in."""
# SPDX-License-Identifier: AGPL-3.0-only
from __future__ import annotations

import json
import os
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory

from android_guest import elapsed_ms, match_node, performance_sample
from device_previews import APP, PACKAGE, android, apple, coordinates, rectangle, run, screen, validate_runner, wait_for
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


def school_snapshot(nodes):
    """Only accept the School Manager preview from this emulator's launcher."""
    def launcher(kind):
        return [node for node in nodes if node.get("package") == "com.android.launcher3"
                and node.get("resource-id") == "com.android.launcher3:id/" + kind]

    # Android 15 names the parent task. Android 16 names the snapshot.
    # Use the actual child relationship, never the order of the cards.
    children = {child for task in launcher("task") if task.get("content-desc") == "School Manager"
                for child in task}
    matches = [node for node in launcher("snapshot")
               if node.get("content-desc") == "School Manager" or (not node.get("content-desc") and node in children)]
    if len(matches) != 1:
        return None

    bounds = rectangle(matches[0])
    for panel in launcher("overview_panel"):
        left, _, right, _ = rectangle(panel)
        if bounds[0] == left:
            return bounds, "left"
        if bounds[2] == right:
            return bounds, "right"
    return bounds, None


def android_overview(adb, check_return):
    """Inspect both a live task and the snapshot after Home on the isolated launcher."""
    def inspect():
        return wait_for(lambda: school_snapshot(screen(adb)), "School Manager missing from Recents", 30)

    def check_frame(bounds):
        frame = adb("exec-out", "screencap", "-p", timeout=15)
        subprocess.run(["node", APP / "scripts/ci/task-preview.js", *map(str, bounds)],
                       input=frame, check=True, timeout=15)

    def key(name):
        adb("shell", "input", "keyevent", name)

    if (adb("shell", "getprop", "ro.kernel.qemu").strip() != b"1"
            or adb("shell", "settings", "get", "global", "airplane_mode_on").strip() != b"1"):
        raise RuntimeError("The Recents test requires an offline emulator")
    for mode in ("live", "saved"):
        if mode == "saved":
            key("KEYCODE_HOME")
            wait_for(lambda: any(n.get("package") == "com.android.launcher3" for n in screen(adb)),
                     "Missing test launcher", 30)
        key("KEYCODE_APP_SWITCH")
        bounds, clipped = inspect()
        check_frame(bounds)
        if clipped:
            # The first visit can land beside Clear all. Check the exposed
            # portion before sliding the same card fully into view.
            x, y, right, bottom = bounds
            middle = str((y + bottom) // 2)
            inset = (right - x) // 8
            start, end = x + inset, right - inset
            if clipped == "right":
                start, end = end, start
            adb("shell", "input", "swipe", str(start), middle, str(end), middle, "360")
            bounds, clipped = inspect()
            if clipped:
                raise RuntimeError("School Manager preview is still clipped")
            check_frame(bounds)
        x, y, right, bottom = bounds
        adb("shell", "input", "tap", str((x + right) // 2), str((y + bottom) // 2))
        check_return()
        print("Verified covered", mode, "task and return to the guest screen", flush=True)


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
    android_overview(adb, lambda: controls("Add subject"))

    # Leave the original guest class intact. A second visit must start
    # with both assignments unchecked, even in the same process.
    for edit in (True, False):
        home = controls("Add subject", "Try a sample class")
        shell("input", "tap", *coordinates(match_node(home, "Try a sample class")))
        task = re.compile(r"^Exercises 8 to 12\b")
        demo = controls("Homework done · 0 of 2", "Close sample", task)
        if edit:
            shell("input", "tap", *coordinates(match_node(demo, task)))
            demo = controls("Homework done · 1 of 2", "Close sample")
        shell("input", "tap", *coordinates(match_node(demo, "Close sample")))
    controls("Add subject")
    print("Verified offline sample changes, reset on exit and the empty guest class", flush=True)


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
