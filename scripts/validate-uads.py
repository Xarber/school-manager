#!/usr/bin/env python3
"""Validate structure and evidence; this is not a functional compliance claim."""
import datetime
import json
import sys
from pathlib import Path

from jsonschema import Draft202012Validator, FormatChecker

root = Path(__file__).resolve().parents[1]
manifest = json.loads((root / "uads.json").read_text())
registry = json.loads((root / "config/uads-requirements.json").read_text())
schema = json.loads((root / "config/uads-schema.json").read_text())
Draft202012Validator.check_schema(schema)
errors = [str(error.message) for error in Draft202012Validator(schema, format_checker=FormatChecker()).iter_errors(manifest)]
known = {entry["id"] for entry in registry}
ids = [entry.get("id") for entry in manifest.get("requirements", [])]
if len(ids) != len(set(ids)) or len(known) != len(registry):
    errors.append("Duplicate requirement identifier")
if set(ids) != known:
    errors.append("Registry and manifest do not cover the same requirement identifiers")
for entry in manifest.get("requirements", []):
    if entry.get("state") == "passed" and not entry.get("evidence"):
        errors.append(f"{entry['id']} passed without evidence")
    for evidence in entry.get("evidence", []):
        if not evidence.startswith("https://") and not (root / evidence).is_file():
            errors.append(f"Missing evidence: {evidence}")
for exception in manifest.get("exceptions", []):
    if exception.get("id") not in known:
        errors.append("Unknown exception requirement")
    if exception.get("expiresOn") and exception["expiresOn"] < datetime.date.today().isoformat():
        errors.append("Expired exception: " + exception["id"])
if errors:
    print("\n".join(errors), file=sys.stderr)
    sys.exit(1)
print(f"UADS structure validated: {len(ids)} section-level declarations. Functional verification remains separate.")
