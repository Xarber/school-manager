#!/usr/bin/env python3
"""Install and reopen the packaged site on a disposable iOS Simulator."""
# SPDX-License-Identifier: AGPL-3.0-only
import json
import os
from pathlib import Path
import subprocess
import sys

from device_previews import APP, DEVICES, choose_simulator, run, validate_runner
from installation_preview import serve
from ios_guest import test_passed

SCHEME = "SchoolWebTests"


def exercise(uid, case):
    workspace = Path(os.environ["RUNNER_TEMP"])
    result = subprocess.run([
        "xcodebuild", "test", "-project", workspace / (SCHEME + ".xcodeproj"),
        "-scheme", SCHEME, "-configuration", "Release", "-sdk", "iphonesimulator",
        "-destination", "platform=iOS Simulator,id=" + uid, "-parallel-testing-enabled", "NO",
        "-derivedDataPath", workspace / "SafariDerivedData", "-only-testing:" + SCHEME + "/SafariUITests/" + case,
        "ARCHS=arm64", "ONLY_ACTIVE_ARCH=YES", "CODE_SIGN_IDENTITY=-",
    ], cwd=APP, text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=1100)
    lines = [line for line in result.stdout.splitlines()
             if any(term in line.lower() for term in ("test case", "error:", "testing failed", "executed ", "** test", "safari preview "))]
    for line in lines[-22:]:
        print(line[:1100] if "Safari preview " in line else line[:490], flush=True)
    if result.returncode or not test_passed(result.stdout, case):
        raise RuntimeError("Simulator did not confirm " + case)


def check(product):
    validate_runner(os.environ, product)
    if product not in ("iphone", "ipad") or os.environ.get("EXPO_PUBLIC_API_URL") != "https://school.invalid":
        raise RuntimeError("Only a disposable iOS simulator can install the test site")
    devices = json.loads(run("xcrun", "simctl", "list", "devices", "available", "-j"))["devices"]
    model = choose_simulator(devices, DEVICES[product])
    uid = model["udid"]
    print("School Manager in Safari on", model["name"], flush=True)
    try:
        run("xcrun", "simctl", "bootstatus", uid, "-b", timeout=720)
        with serve():
            exercise(uid, "testInstallFromSafari")
        print("Local server offline. Reopening from the Home Screen.", flush=True)
        exercise(uid, "testReopenWithoutServer")
    finally:
        try:
            run("xcrun", "simctl", "shutdown", uid, timeout=90)
        except (RuntimeError, subprocess.TimeoutExpired) as error:
            print("Simulator cleanup warning:", error, file=sys.stderr)


if __name__ == "__main__":
    check(sys.argv[1])
