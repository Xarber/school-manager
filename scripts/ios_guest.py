#!/usr/bin/env python3
"""Exercise the standard router and guest storage from a simulator UI test."""
# SPDX-License-Identifier: AGPL-3.0-only
from __future__ import annotations

import json
import os
from pathlib import Path
import subprocess
import sys

from simulator_ui import test_passed
from device_previews import APP, DEVICES, choose_simulator, run, validate_runner


def guest_plan(derived):
    # This directory belongs to just one build-for-testing on a fresh
    # worker. Never pick an arbitrary plan or silently trigger a rebuild.
    products = derived / "Build" / "Products"
    plans = list(products.glob("*.xctestrun"))
    if len(plans) != 1 or not plans[0].name.startswith("SchoolManagerGuest"):
        raise RuntimeError("Expected one School Manager guest test plan")
    plan = plans[0]
    if not plan.is_file() or plan.is_symlink() or not plan.stat().st_size:
        raise RuntimeError("The guest test plan is empty or unavailable")
    return plan


def check(product):
    validate_runner(os.environ, product)
    if product not in ("iphone", "ipad") or os.environ.get("EXPO_PUBLIC_API_URL") != "https://school.invalid":
        raise RuntimeError("Only the disposable simulator build can run guest tests")
    plan = guest_plan(Path(os.environ["RUNNER_TEMP"]) / "GuestDerivedData")
    devices = json.loads(run("xcrun", "simctl", "list", "devices", "available", "-j"))["devices"]
    model = choose_simulator(devices, DEVICES[product])
    uid = model["udid"]
    print("School Manager guest test on", model["name"], flush=True)
    try:
        run("xcrun", "simctl", "bootstatus", uid, "-b", timeout=720)
        print("Running the prebuilt guest test on", model["name"], flush=True)
        job = subprocess.run([
            "xcodebuild", "test-without-building", "-xctestrun", plan,
            "-destination", "platform=iOS Simulator,id=" + uid, "-parallel-testing-enabled", "NO",
            "-only-testing:SchoolManagerGuest/GuestUITests/testReopenLocalLesson",
        ], cwd=APP, text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=2200)
        lines = [line for line in job.stdout.splitlines()
                 if any(term in line.lower() for term in ("test case", "error:", "testing failed", "executed ", "** test"))]
        for line in lines[-22:]:
            print(line[:470])
        if job.returncode or not test_passed(job.stdout):
            raise RuntimeError("The simulator did not confirm the guest lesson workflow")
    finally:
        try:
            run("xcrun", "simctl", "shutdown", uid, required=False, timeout=90)
        except subprocess.TimeoutExpired as error:
            print("Simulator cleanup warning:", error, file=sys.stderr)


if __name__ == "__main__":
    check(sys.argv[1])
