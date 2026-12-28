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


def test_passed(output, case="testReopenLocalLesson"):
    # A scheme with no scheduled tests can still build successfully.
    return "** TEST SUCCEEDED **" in output and bool(re.search(
        rf"Test [Cc]ase .*\b{re.escape(case)}\b.*\bpassed\b", output))


def exercise(uid, suite, case):
    workspace = Path(os.environ["RUNNER_TEMP"])
    result = subprocess.run([
        "xcodebuild", "test", "-project", workspace / (SCHEME + ".xcodeproj"),
        "-scheme", SCHEME, "-configuration", "Release", "-sdk", "iphonesimulator",
        "-destination", "platform=iOS Simulator,id=" + uid, "-parallel-testing-enabled", "NO",
        "-derivedDataPath", workspace / "PreviewDerivedData", "-only-testing:" + SCHEME + "/" + suite + "/" + case,
        host_architecture(), "ONLY_ACTIVE_ARCH=YES", "CODE_SIGN_IDENTITY=-",
    ], cwd=Path(__file__).resolve().parents[1] / "app", text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=1100)
    lines = [line for line in result.stdout.splitlines()
             if any(term in line.lower() for term in ("test case", "error:", "testing failed", "executed ", "** test", "safari preview ", "icon preview "))]
    for line in lines[-22:]:
        print(line[:1100] if "Safari preview " in line else line[:490], flush=True)
    if result.returncode or not test_passed(result.stdout, case):
        raise RuntimeError("Simulator did not confirm " + case)
