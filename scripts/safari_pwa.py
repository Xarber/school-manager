#!/usr/bin/env python3
"""Install and reopen the packaged site on a disposable iOS Simulator."""
# SPDX-License-Identifier: AGPL-3.0-only
import json
import os
from pathlib import Path
import subprocess
import sys

from device_previews import DEVICES, choose_simulator, run, validate_runner
from installation_preview import serve
from simulator_ui import exercise


def check(product):
    validate_runner(os.environ, product)
    if product not in ("iphone", "ipad") or os.environ.get("EXPO_PUBLIC_API_URL") != "https://school.invalid":
        raise RuntimeError("Only a disposable iOS simulator can install the test site")
    devices = json.loads(run("xcrun", "simctl", "list", "devices", "available", "-j"))["devices"]
    model = choose_simulator(devices, DEVICES[product])
    uid = model["udid"]
    print("School Manager in Safari on", model["name"], flush=True)
    booting = False
    try:
        with serve() as confirm:
            # Check the same file on each side of the expensive cold boot.
            confirm()
            booting = True
            run("xcrun", "simctl", "bootstatus", uid, "-b", timeout=720)
            confirm()
            exercise(uid, "SafariUITests", "testInstallFromSafari")
        print("Local server offline. Reopening from the Home Screen.", flush=True)
        exercise(uid, "SafariUITests", "testReopenWithoutServer")
    except (RuntimeError, subprocess.SubprocessError):
        # The runner has a fresh simulator, the loopback export and no
        # accounts. Keep only the screen left by this failed test.
        if booting:
            output = Path(os.environ["RUNNER_TEMP"]) / (product + "-pwa.png")
            try:
                run("xcrun", "simctl", "io", uid, "screenshot", str(output), timeout=30, required=False)
            except subprocess.TimeoutExpired:
                print("Simulator screenshot unavailable", file=sys.stderr)
        raise
    finally:
        try:
            if booting:
                run("xcrun", "simctl", "shutdown", uid, timeout=90)
        except (RuntimeError, subprocess.TimeoutExpired) as error:
            print("Simulator cleanup warning:", error, file=sys.stderr)


if __name__ == "__main__":
    check(sys.argv[1])
