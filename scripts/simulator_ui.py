"""Run and verify a single XCUITest against an already prepared simulator."""
# SPDX-License-Identifier: AGPL-3.0-only
import os
import platform
from pathlib import Path
import re
import subprocess

SCHEME = "SchoolPreviewTests"


def host_architecture():
    # The UI test runner and its host must agree with the simulator.
    arch = platform.machine()
    if arch not in ("arm64", "x86_64"):
        raise RuntimeError(f"Unsupported Simulator architecture {arch}")
    return f"ARCHS={arch}"


def test_passed(output, case="testReopenLocalLesson", *, prebuilt=False):
    # Xcode distinguishes test-without-building from a regular test run.
    # A successful scheme alone can still mean that zero tests ran.
    receipts = {"** TEST SUCCEEDED **"}
    if prebuilt:
        receipts.add("** TEST EXECUTE SUCCEEDED **")
    if not any(line.strip() in receipts for line in output.splitlines()):
        return False
    return bool(re.search(rf"Test [Cc]ase .*\b{re.escape(case)}\b.*\bpassed\b", output))


def exercise(uid, suite, case):
    workspace = Path(os.environ["RUNNER_TEMP"])
    command = [
        "xcodebuild", "test", "-project", workspace / (SCHEME + ".xcodeproj"),
        "-scheme", SCHEME, "-configuration", "Release", "-sdk", "iphonesimulator",
        "-destination", "platform=iOS Simulator,id=" + uid, "-destination-timeout", "90",
        "-parallel-testing-enabled", "NO",
        "-derivedDataPath", workspace / "PreviewDerivedData", "-only-testing:" + SCHEME + "/" + suite + "/" + case,
        host_architecture(), "ONLY_ACTIVE_ARCH=YES", "CODE_SIGN_IDENTITY=-",
    ]
    run_test(uid, command, case, timeout=1100)


def run_test(uid, command, case, *, timeout):
    """Run an explicit suite or the guest app's prebuilt test plan."""
    for attempt in range(2):
        result = subprocess.run(command, cwd=Path(__file__).resolve().parents[1] / "app",
                                text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=timeout)
        # Simulator discovery can fail between installation and offline
        # relaunch. Keep the same data and server state. Never retry a test
        # whose runner actually started, even if it later lost the device.
        missing = "xcodebuild: error: Unable to find a device matching the provided destination specifier" in result.stdout
        started = re.search(r"Test (?:Suite|Case)|Testing started|\*\* TEST", result.stdout, re.IGNORECASE)
        if not result.returncode or attempt or not missing or started:
            break
        print("Destination unavailable before testing. Checking the same simulator once.", flush=True)
        subprocess.run(["xcrun", "simctl", "bootstatus", uid, "-b"], check=True, timeout=180)
    lines = [line for line in result.stdout.splitlines()
             if any(term in line.lower() for term in ("test case", "error:", "testing failed", "executed ", "** test", "safari preview ", "icon preview "))]
    for line in lines[-22:]:
        print(line[:1100] if "Safari preview " in line else line[:490], flush=True)
    if result.returncode or not test_passed(result.stdout, case, prebuilt=command[1] == "test-without-building"):
        raise RuntimeError("Simulator did not confirm " + case)
