#!/usr/bin/env python3
"""Exercise the actual project contract and protect the failure paths."""
# SPDX-License-Identifier: AGPL-3.0-only
from copy import deepcopy
from pathlib import Path
import runpy
import unittest

validator = runpy.run_path(str(Path(__file__).with_name("validate-uads.py")))
read = validator["read"]
schema = read("config/uads-schema.json")
manifest = read("uads.json")
registry = read("config/uads-requirements.json")


class Contract(unittest.TestCase):
    def setUp(self):
        self.data = deepcopy(manifest)
        self.rules = deepcopy(registry)
        self.items = self.data["requirements"]

    def errors(self):
        return validator["validate"](self.data, self.rules, schema)

    def test_project_contract(self):
        self.assertEqual(self.errors(), [])
        self.assertEqual(validator["gates"](), [])

    def test_incomplete_platforms_and_missing_checks(self):
        self.data["project"]["platforms"].remove("ios")
        self.data["project"]["profiles"].remove("backend-service")
        self.data["features"]["pwa"]["source"] = "../LICENSE"
        self.data["qualityGates"]["workflow"] = ".git/config"
        self.rules[1]["checks"] = ["missing-test.js"]
        self.assertGreaterEqual(len(self.errors()), 5)

    def test_malformed_and_duplicate_records(self):
        self.items[0] = deepcopy(self.items[1])
        self.assertTrue(self.errors())
        self.items[0] = None
        self.assertTrue(self.errors())
        self.assertTrue(validator["validate"]([], self.rules, schema))

    def test_dependencies_and_downgrade(self):
        self.rules[0]["dependencies"] = [self.rules[1]["id"]]
        self.rules[1]["dependencies"] = [self.rules[0]["id"], "UADS-UI-998"]
        self.items[0]["applicability"] = "optional"
        self.assertGreaterEqual(len(self.errors()), 3)

    def test_verification_requires_real_references(self):
        self.items[0].update(state="passed", evidence=["docs/TESTING.md"])
        self.assertTrue(self.errors())
        proof = next(row["proof"] for row in self.items if "proof" in row)
        self.items[0].update(proof={**proof, "run": 1})
        self.assertTrue(self.errors())
        self.items[0].update(evidence=["../server/.env", "https://example.test/a?token=redacted"])
        self.assertGreaterEqual(len(self.errors()), 2)

    def test_exception_requires_approval_expiration_and_pairing(self):
        self.items[0].update(applicability="approved-exception", state="waived")
        self.assertTrue(self.errors())
        example = {
            "id": self.items[0]["id"], "scope": "test fixture", "platforms": ["web"],
            "reason": "demonstrate validation", "risks": "isolated test", "mitigations": "memory only",
            "approvedBy": "fixture", "approvedOn": "2020-01-01", "review": "test end",
        }
        self.data["exceptions"] = [example]
        self.assertEqual(self.errors(), [])
        example["expiresOn"] = "2021-01-02"
        self.assertTrue(self.errors())
        example["expiresOn"] = "not-a-date"
        self.assertTrue(self.errors())


if __name__ == "__main__":
    unittest.main()
