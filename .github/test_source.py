# SPDX-License-Identifier: AGPL-3.0-only
import hashlib
import io
import plistlib
import unittest
import zipfile

from update_json import BUNDLE, REPO, SOURCE, device_asset, inspect_device, preserve_versions, read, regenerate, stable_release


def release(tag, preview=False, draft=False):
    return {"tag_name": tag, "prerelease": preview, "draft": draft, "published_at": "2026-08-19T22:35:50Z"}


def sample(name="school.ipa", platform="iPhoneOS", identifier=BUNDLE, extension=False):
    info = {
        "CFBundleIdentifier": identifier, "CFBundleShortVersionString": "1.0.5",
        "CFBundleSupportedPlatforms": [platform], "CFBundleVersion": "1", "MinimumOSVersion": "16.4",
        "NSCameraUsageDescription": "Read a school code",
    }
    output = io.BytesIO()
    with zipfile.ZipFile(output, "w") as archive:
        archive.writestr("Payload/School.app/Info.plist", plistlib.dumps(info))
        if extension:
            archive.writestr("Payload/School.app/PlugIns/Example.appex/Info.plist", plistlib.dumps(info))
    data = output.getvalue()
    return data, {
        "name": name, "state": "uploaded", "digest": "sha256:" + hashlib.sha256(data).hexdigest(),
        "size": len(data), "browser_download_url": f"https://github.com/{REPO}/releases/download/v1.0.5/{name}",
    }


class SourceTests(unittest.TestCase):
    def test_select_latest_complete_stable(self):
        rows = [release("0.0"), release("v8.0.0", draft=True), release("v4.0.0", preview=True),
                release("sources-v1.0"), release("v2.0.0-beta.1"), release("v1.9.9"), release("v1.10.0")]
        self.assertEqual(stable_release(rows)["tag_name"], "v1.10.0")
        for tag in ["v1.9.9", "0.0", "v4.0.0"]:
            with self.assertRaises(ValueError):
                stable_release(rows, tag)
        with self.assertRaises(ValueError):
            stable_release(rows[:4])

    def test_unique_uploaded_device_asset_required(self):
        _, good = sample()
        _, simulator = sample("school-simulator.ipa")
        row = release("v1.0.5")
        self.assertEqual(device_asset(dict(row, assets=[good, simulator])), good)
        for assets in ([good, good], [simulator], [dict(good, digest=None)], [dict(good, size=-1)],
                       [dict(good, browser_download_url="https://invalid.test/file")], [dict(good, state="pending")]):
            with self.assertRaises(ValueError):
                device_asset(dict(row, assets=assets))

    def test_validate_integrity_identifier_and_device_class(self):
        data, item = sample()
        for value, info in [(data + b"bad", item), (data, dict(item, digest="sha256:" + "a" * 64)),
                            sample(platform="iPhoneSimulator"), sample(identifier="example"), sample(extension=True)]:
            with self.assertRaises(ValueError):
                inspect_device(value, info, "1.0.5")
        with self.assertRaises(ValueError):
            inspect_device(data, item, "1.1.0")

    def test_metadata_repair_keeps_original_notes_only_for_the_same_file(self):
        data, item = sample()
        metadata, permissions = inspect_device(data, item, "1.0.5")
        args = (release("v1.0.5"), item, metadata, permissions)
        source = read(SOURCE)
        source["apps"][0]["versions"] = []
        first = regenerate(source, *args)
        original = first["apps"][0]["versions"][0]
        original.update(localizedDescription="Original notes")
        del original["sha256"]
        repaired = regenerate(first, *args)["apps"][0]["versions"][0]
        self.assertEqual(repaired, dict(original, sha256=metadata["sha256"]))
        original.update(sha256="0" * 64)
        self.assertNotEqual(regenerate(first, *args)["apps"][0]["versions"][0]["localizedDescription"],
                            "Original notes")

    def test_preserve_earlier_versions_and_sync_legacy_fields(self):
        data, item = sample()
        metadata, permissions = inspect_device(data, item, "1.0.5")
        source = read(SOURCE)
        source["apps"][0]["versions"] = [{"version": "1.0.2"}, {"version": "1.0.4"}]
        args = (release("v1.0.5"), item, metadata, permissions)
        changed = regenerate(source, *args)
        app = changed["apps"][0]
        self.assertEqual(app["version"], "1.0.5")
        self.assertEqual(app["appPermissions"]["privacy"], {"NSCameraUsageDescription": "Read a school code"})
        self.assertEqual(app["downloadURL"], app["versions"][0]["downloadURL"])
        self.assertEqual([row["version"] for row in app["versions"]], ["1.0.5", "1.0.4", "1.0.2"])
        self.assertEqual(regenerate(changed, *args), changed)
        preserve_versions(source, changed)
        with self.assertRaises(ValueError):
            preserve_versions(changed, source)
        self.assertEqual(len(source["apps"][0]["versions"]), 2)
        source["apps"][0]["versions"].append({"version": "2.0.0"})
        with self.assertRaises(ValueError):
            regenerate(source, *args)


if __name__ == "__main__":
    unittest.main()
