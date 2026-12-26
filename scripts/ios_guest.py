#!/usr/bin/env python3
"""Exercise the standard router and guest storage from a simulator UI test."""
# SPDX-License-Identifier: AGPL-3.0-only
from __future__ import annotations

import json
import os
from pathlib import Path
import re
import subprocess
import sys

from device_previews import APP, DEVICES, choose_simulator, run, validate_runner


def test_passed(output, case="testReopenLocalLesson"):
    # A scheme with no scheduled tests can still build successfully.
    return "** TEST SUCCEEDED **" in output and bool(re.search(
        rf"Test [Cc]ase .*\b{re.escape(case)}\b.*\bpassed\b", output))


def check(product):
    validate_runner(os.environ, product)
    if product not in ("iphone", "ipad") or os.environ.get("EXPO_PUBLIC_API_URL") != "https://school.invalid":
        raise RuntimeError("Only the disposable simulator build can run guest tests")
    devices = json.loads(run("xcrun", "simctl", "list", "devices", "available", "-j"))["devices"]
    model = choose_simulator(devices, DEVICES[product])
    uid = model["udid"]
    print("School Manager guest test on", model["name"], flush=True)
    derived = Path(os.environ["RUNNER_TEMP"]) / "GuestDerivedData"
    try:
        job = subprocess.run([
            "xcodebuild", "test", "-workspace", "ios/SchoolManager.xcworkspace",
            "-scheme", "SchoolManagerGuest", "-configuration", "Release", "-sdk", "iphonesimulator",
            "-destination", "platform=iOS Simulator,id=" + uid, "-parallel-testing-enabled", "NO",
            "-derivedDataPath", derived, "-only-testing:SchoolManagerGuest/GuestUITests/testReopenLocalLesson",
            "ARCHS=arm64", "ONLY_ACTIVE_ARCH=YES", "CODE_SIGN_IDENTITY=-",
        ], cwd=APP, text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=2200)
        lines = [line for line in job.stdout.splitlines()
                 if any(term in line.lower() for term in ("test case", "error:", "testing failed", "executed ", "** test"))]
        for line in lines[-22:]:
            print(line[:470])
        if job.returncode or not test_passed(job.stdout):
            raise RuntimeError("The simulator did not confirm the guest lesson workflow")
    finally:
        run("xcrun", "simctl", "shutdown", uid, required=False, timeout=90)


if __name__ == "__main__":
    check(sys.argv[1])
