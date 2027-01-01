#!/usr/bin/env python3
"""Check School Manager's evidence model without treating declarations as functional proof."""
# SPDX-License-Identifier: AGPL-3.0-only
from collections import Counter
from datetime import date, datetime, timezone
from graphlib import TopologicalSorter, CycleError
import hashlib
import json
from pathlib import Path
import re
import sys
import tomllib
from urllib.parse import unquote, urlparse

from jsonschema import Draft202012Validator, FormatChecker

ROOT = Path(__file__).resolve().parents[1]
OUTCOMES = ("passed", "failed", "pending", "blocked", "waived", "not-applicable")


def read(path):
    return json.loads((ROOT / path).read_text(encoding="utf-8"))


def local_file(name):
    path = Path(name)
    if path.is_absolute() or ".." in path.parts or set(path.parts) & {".git", "node_modules"}:
        return False
    source = ROOT / path
    return source.resolve().is_relative_to(ROOT) and source.is_file() and not source.is_symlink()


def evidence_exists(location):
    url = urlparse(location)
    if not url.scheme:
        return local_file(location)
    return bool(url.scheme == "https" and url.netloc and url.hostname
                and not (url.username or url.password or url.query))


def check_schema(value, schema):
    Draft202012Validator.check_schema(schema)
    validator = Draft202012Validator(schema, format_checker=FormatChecker())
    # Invalid values can contain secrets. Report the field and the violated rule only.
    return [f"{error.json_path}: invalid {error.validator}" for error in validator.iter_errors(value)]


def validate(manifest, registry, schema):
    errors = check_schema(manifest, schema)
    errors += check_schema(registry, schema["$defs"]["registry"])
    if errors:
        return errors

    def check(ok, message):
        if not ok:
            errors.append(message)

    project = manifest["project"]
    profiles = {"mobile-app", "desktop-app", "web-app", "backend-service"}
    targets = {"ios", "android", "web", "macos", "windows", "linux"}
    check(profiles.issubset(project["profiles"]), "Missing School Manager application profile")
    check(targets.issubset(project["platforms"]), "Missing School Manager target platform")
    check(manifest["uadsVersion"] == "2026-12-06-user-supplied", "Review the new UADS baseline before adopting it")
    for key in schema["properties"]["features"]["required"]:
        check(manifest["features"][key]["required"], "Missing required capability: " + key)
    for name, feature in manifest["features"].items():
        check(local_file(feature["source"]), "Missing source for " + name)
    for key in ("coverage", "workflow", "budgets", "release"):
        check(local_file(manifest["qualityGates"][key]), "Missing gate: " + key)

    declarations = {entry["id"]: entry for entry in manifest["requirements"]}
    known = {entry["id"]: entry for entry in registry}
    exceptions = {entry["id"]: entry for entry in manifest["exceptions"]}
    check(len(known) == len(registry), "Duplicate requirement identifier in registry")
    check(len(declarations) == len(manifest["requirements"]), "Duplicate requirement identifier in manifest")
    check(len(exceptions) == len(manifest["exceptions"]), "Duplicate exception identifier")
    check(known.keys() == declarations.keys(), "Registry and manifest identifiers differ")
    check({entry["section"] for entry in registry} == set(range(53)), "UADS sections 0 to 52 must all be mapped")
    check({row["gate"] for row in registry} == set(schema["$defs"]["registry"]["items"]["properties"]["gate"]["enum"]),
          "A verification gate has no registered requirements")

    graph = TopologicalSorter()
    for entry in registry:
        key = entry["id"]
        graph.add(key, *entry["dependencies"])
        for parent in entry["dependencies"]:
            check(parent in known, key + " depends on an unknown requirement")
        for path in entry["checks"]:
            check(local_file(path), key + " references a missing or unsafe check")
    try:
        graph.prepare()
    except CycleError:
        errors.append("Circular requirement dependency")

    now = datetime.now(timezone.utc)
    for key, entry in exceptions.items():
        check(key in declarations and declarations[key]["state"] == "waived", key + " has an unpaired exception")
        check(set(entry["platforms"]).issubset(targets), key + " has an unknown exception platform")
        approved = date.fromisoformat(entry["approvedOn"])
        check(approved <= now.date(), key + " has a future approval")
        if "releaseVersion" in entry:
            check(entry["releaseVersion"] == read("app/package.json")["version"],
                  key + " requires review for this release")
        if "expiresOn" in entry:
            deadline = date.fromisoformat(entry["expiresOn"])
            check(approved <= deadline and deadline >= now.date(), key + " has an invalid or expired exception")

    for key, entry in declarations.items():
        state = entry["state"]
        classification = entry["applicability"]
        check((state == "waived") == (classification == "approved-exception" and key in exceptions),
              key + " requires paired waiver and approval")
        check(classification != "approved-exception" or state == "waived", key + " is missing exception status")
        check((state == "not-applicable") == (classification == "not-applicable"), key + " inconsistent applicability")
        if known.get(key, {}).get("priority") == "mandatory":
            check(classification in ("required", "approved-exception"), key + " silently downgrades a required control")
        if state in ("blocked", "not-applicable", "failed"):
            check(bool(entry.get("reason")), key + " requires a specific reason")
        if state in ("passed", "failed"):
            check(bool(entry.get("proof") and entry["evidence"]), key + " has no executed check or evidence")
        for evidence in entry["evidence"]:
            check(evidence_exists(evidence), key + " has missing or unsafe evidence")
        proof = entry.get("proof")
        if proof:
            measured = datetime.fromisoformat(proof["measuredAt"].replace("Z", "+00:00"))
            check(measured <= now, key + " has a future execution time")
            if "run" in proof:
                run = f"https://github.com/{project['repository']}/actions/runs/{proof['run']}"
                check(run in entry["evidence"], key + " does not link to its reported run")
    return errors


def task_errors(queue):
    states = {"Queued", "In Progress", "Implemented", "Verified", "Blocked", "Failed"}
    rows = [line.strip().strip("|").split("|") for line in queue.splitlines()
            if line.lstrip().startswith("| SM-")]
    if not rows:
        return ["Missing School Manager task ledger"]
    errors = []
    for number, row in enumerate(rows, 1):
        expected = f"SM-{number:02}"
        if len(row) != 4 or any(not cell.strip() for cell in row):
            errors.append(f"{expected} needs a request, state and next action or evidence")
            continue
        if row[0].strip() != expected or row[2].strip() not in states:
            errors.append(f"Review task identifier or state at {expected}")
    return errors


def documentation_errors(page, content):
    errors = []
    # These guides use inline Markdown links. Relative parent links are
    # legitimate, but resolving one must never leave the repository.
    for address in re.findall(r"!?\[[^\]\n]*\]\(([^\s)]+)\)", content):
        link = urlparse(address)
        if link.scheme or link.netloc or not link.path:
            continue
        target = (ROOT / page).parent / unquote(link.path)
        if target.is_symlink() or not target.resolve().is_relative_to(ROOT) or not target.is_file():
            errors.append(f"Missing or unsafe local reference in {page}: {link.path}")
    return errors


def project_guides():
    errors = task_errors((ROOT / "docs/ACTIVE_TASKS.md").read_text(encoding="utf-8"))
    pages = ["AGENTS.md", "README.md", "app/README.md", "docs/INDEX.md"]
    pages.extend(str(path.relative_to(ROOT)) for path in (ROOT / "docs").glob("*.md"))
    for page in sorted(set(pages)):
        if not local_file(page):
            errors.append("Missing project guide: " + page)
            continue
        errors.extend(documentation_errors(page, (ROOT / page).read_text(encoding="utf-8")))
    return errors


def gates():
    errors = []
    errors.extend(project_guides())
    # Normalized GNU AGPL v3 text. Ignore line wrapping and line endings.
    license_text = b" ".join((ROOT / "LICENSE").read_bytes().split())
    if hashlib.sha256(license_text).hexdigest() != "2cd0fb7883a3b3553dedbb0bad171646d46f51e2642951aae7c59cb5cec86c46":
        errors.append("Review the full AGPL version 3 license")
    desktop = tomllib.loads((ROOT / "app/src-tauri/Cargo.toml").read_text(encoding="utf-8"))
    if desktop["package"].get("license") != "AGPL-3.0-only":
        errors.append("Review desktop package license")
    budgets = read("config/performance-budgets.json")
    coverage = budgets["coverage"]
    if not (80 <= coverage["lines"] <= 100 and 70 <= coverage["branches"] <= 100
            and re.fullmatch("[a-f0-9]{40}", coverage["base"])):
        errors.append("Invalid changed-code gate")
    for name, keys in {
        "backend": ("healthP95Ms", "apiP95Ms"),
        "web": ("lcpMs", "inpMs", "cls", "initialJsGzipBytes"),
        "native": ("coldStartMs", "navigationMs", "peakMemoryMiB", "frameMs"),
    }.items():
        if not all(type(budgets[name].get(key)) in (int, float) and budgets[name][key] > 0 for key in keys):
            errors.append("Invalid " + name + " budgets")

    package = read("app/package.json")
    expo = read("app/app.json")["expo"]
    metadata = read("config/release-metadata.json")
    check_ids = (package["packageIdentifier"], expo["android"]["package"], expo["ios"]["bundleIdentifier"])
    if set(check_ids) != {metadata["package"]}:
        errors.append("Package identifier drift")
    for channel in ("stable", "beta"):
        if sorted(metadata["formats"][channel]) != ["aab", "apk", "ipa", "simulator"]:
            errors.append("Incomplete build formats for " + channel)
    for name in ("marketingVersionSource", "buildIdentitySource", "releaseWorkflow", "history", "releaseData", "screenshots"):
        if not local_file(metadata[name]):
            errors.append("Missing release source: " + name)
    for project, needed in (("app", ("lint", "typecheck", "test:coverage", "test:browser-session", "test:web", "export:web", "capture:web", "screenshots")),
                            ("server", ("lint", "test:coverage"))):
        item = read(project + "/package.json")
        if item.get("license") != "AGPL-3.0-only":
            errors.append("Review package license in " + project)
        if not all(item["scripts"].get(script) for script in needed):
            errors.append("Missing quality script in " + project)
    return errors


def main():
    try:
        manifest = read("uads.json")
        errors = validate(manifest, read("config/uads-requirements.json"), read("config/uads-schema.json"))
        errors.extend(gates())
    except (KeyError, OSError, TypeError, ValueError) as error:
        print("Invalid compliance input or missing file.", type(error).__name__, file=sys.stderr)
        return 1
    if errors:
        print("\n".join(errors), file=sys.stderr)
        return 1
    counts = Counter(entry["state"] for entry in manifest["requirements"])
    print("UADS structure valid. Recorded evidence states only.")
    print(", ".join(f"{key} {counts[key]}" for key in OUTCOMES))
    return 0


if __name__ == "__main__":
    sys.exit(main())
