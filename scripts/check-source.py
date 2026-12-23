#!/usr/bin/env python3
"""Check repository sources without reading the operator's private .env or a dependency tree."""
# SPDX-License-Identifier: AGPL-3.0-only
import base64
import hashlib
import io
import json
import os
from pathlib import Path
import platform
import re
import subprocess
import sys
import tarfile
import tempfile

ROOT = Path(__file__).resolve().parents[1]
TOOLS = {
    "actionlint": (
        "rhysd/actionlint", "1.7.12", {
            "darwin_arm64": "aba9ced2dee8d27fecca3dc7feb1a7f9a52caefa1eb46f3271ea66b6e0e6953f",
            "linux_amd64": "8aca8db96f1b94770f1b0d72b6dddcb1ebb8123cb3712530b08cc387b349a3d8",
        },
    ),
    "gitleaks": (
        "gitleaks/gitleaks", "8.30.1", {
            "darwin_arm64": "b40ab0ae55c505963e365f271a8d3846efbc170aa17f2607f13df610a9aeb6a5",
            "linux_x64": "551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb",
        },
    ),
}


def run(*arguments):
    return subprocess.check_output(arguments, cwd=ROOT)


def require(ok, message):
    if not ok:
        raise ValueError(message)


def verify_dependencies(directory):
    package = json.loads((directory / "package.json").read_text())
    lock = json.loads((directory / "package-lock.json").read_text())
    require(lock["lockfileVersion"] == 3, "Expected package-lock v3")
    for section in ("dependencies", "devDependencies", "optionalDependencies", "version", "name"):
        require(package.get(section) == lock["packages"][""].get(section), f"{directory.name} lock drift in {section}")
    for name, item in lock["packages"].items():
        if not name:
            continue
        source = item.get("resolved", "")
        integrity = item.get("integrity", "")
        require(re.fullmatch(r"sha(512|256|1)-[A-Za-z0-9+/]+=*", integrity), f"Invalid integrity for {name}")
        if source.startswith("file:"):
            file = (directory / source[5:]).resolve()
            require(file.parent == ROOT / "vendor" and file.suffix == ".tgz", f"Unexpected local dependency {name}")
            digest = base64.b64encode(hashlib.sha512(file.read_bytes()).digest()).decode()
            require(integrity == "sha512-" + digest, f"SDK integrity failure in {name}")
        else:
            require(source.startswith("https://registry.npmjs.org/"), f"Unreviewed source for {name}")


def check_tracked():
    issues = []
    paths = run("git", "ls-files", "-z").decode().split("\0")
    for filename in filter(None, paths):
        path = ROOT / filename
        if path.name.startswith(".env") and path.name != ".env.example" or path.suffix in {
            ".pem", ".key", ".jks", ".p8", ".p12", ".keystore", ".mobileprovision",
        }:
            issues.append(filename)
        if path.suffix not in {".js", ".cjs", ".ts", ".tsx", ".kt", ".py", ".md", ".rs", ".json", ".yaml", ".yml"}:
            continue
        if not path.is_file() or path.is_symlink():
            issues.append(filename)
            continue
        source = path.read_text()
        # Product-specific secrets supplement the general history scan.
        if re.search(r"xid-db-[A-Za-z0-9_-]{30,}|EXPO_PUBLIC_[A-Z_]*(?:CLIENT_SECRET|PRIVATE_KEY|DATABASE_KEY|JWT_SECRET)", source):
            issues.append(filename)
        if re.search(r"-----BEGIN (?:OPENSSH |RSA |EC |ENCRYPTED )?PRIVATE KEY-----", source):
            issues.append(filename)
        if filename.startswith(("app/app/", "app/components/", "app/data/", "app/utils/", "server/db/")):
            if re.search(r"(?<!\w)(?:eval|new Function)\s*\(|rejectUnauthorized\s*:\s*false", source):
                issues.append(filename)
    require(not issues, "Review sensitive paths or unsafe configuration in " + ", ".join(sorted(set(issues))))
    print(f"Checked {len(paths) - 1} tracked paths and both lockfiles.")


def executable(name):
    repo, version, hashes = TOOLS[name]
    cpu = platform.machine().lower()
    if cpu == "x86_64":
        cpu = "amd64" if name == "actionlint" else "x64"
    system = platform.system().lower() + "_" + cpu
    require(system in hashes, f"No reviewed {name} package for {system}. Use the Linux quality job.")
    artifact = f"{name}_{version}_{system}.tar.gz"
    url = f"https://github.com/{repo}/releases/download/v{version}/{artifact}"
    payload = run("curl", "--max-time", "75", "--retry", "2", "--proto", "=https", "-fsSL", url)
    require(hashlib.sha256(payload).hexdigest() == hashes[system], f"Unverified {name} download")
    with tarfile.open(fileobj=io.BytesIO(payload), mode="r:gz") as archive:
        item = archive.getmember(name)
        require(item.isfile() and item.size < 100_000_000, "Unexpected tool archive")
        return archive.extractfile(item).read()


def run_tool(name):
    # Keep temporary executables outside source files, in Git's private directory.
    scratch = ROOT / run("git", "rev-parse", "--git-dir").decode().strip()
    with tempfile.NamedTemporaryFile(dir=scratch, prefix=".check-", delete=False) as file:
        path = Path(file.name)
    try:
        path.write_bytes(executable(name))
        path.chmod(0o700)
        if name == "actionlint":
            subprocess.run([path, "-color=false"], cwd=ROOT, check=True)
        else:
            base = json.loads((ROOT / "config/performance-budgets.json").read_text())["coverage"]["base"]
            require(re.fullmatch("[a-f0-9]{40}", base), "Invalid security scan base")
            run("git", "merge-base", "--is-ancestor", base, "HEAD")
            subprocess.run([path, "git", "--no-banner", "--redact=100", "--log-opts=" + base + "..HEAD", "."],
                           cwd=ROOT, check=True)
    finally:
        path.unlink(missing_ok=True)


if __name__ == "__main__":
    try:
        os.chdir(ROOT)
        for directory in ("app", "server"):
            verify_dependencies(ROOT / directory)
        check_tracked()
        for tool in TOOLS:
            if "--tools" in sys.argv or "--" + tool in sys.argv:
                run_tool(tool)
    except (ValueError, KeyError, OSError, subprocess.CalledProcessError) as error:
        sys.exit(str(error))
