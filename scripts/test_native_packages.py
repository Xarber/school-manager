# SPDX-License-Identifier: AGPL-3.0-only
"""Controlled metadata fixtures. These files are never installable builds."""
import io
import plistlib
import struct
import tarfile
import tempfile
from pathlib import Path
import unittest
import zipfile

from native_packages import ABIS, android_metadata, apple, arm64, certificate

INFO = {
    "number": 20, "packageIdentifier": "com.xarber.schoolmanager", "version": "1.1.0",
    "channel": "stable", "commit": "f" * 40,
}
HEADER = struct.pack("<II", 0xFEEDFACF, 0x0100000C)
STANDALONE = {**INFO, "channel": "development", "standaloneTest": True}
CATALOGS = {f"{language}.lproj/{table}.strings": b"fixture"
            for language in ("en", "it") for table in ("AppShortcuts", "Localizable")}


class AppleArchive(unittest.TestCase):
    def setUp(self):
        self.plist = {
            "CFBundleIdentifier": INFO["packageIdentifier"], "SchoolManagerBuildChannel": INFO["channel"],
            "SchoolManagerBuildRevision": INFO["commit"], "CFBundleShortVersionString": INFO["version"],
            "CFBundleVersion": "20", "MinimumOSVersion": "16.4", "CFBundleExecutable": "SchoolManager",
            "CFBundleSupportedPlatforms": ["iPhoneOS"],
        }
        self.binary = HEADER
        self.mode = 0o755
        self.extra = {"main.jsbundle": b"fixture", **CATALOGS}

    def inspect(self, kind, info=INFO):
        files = {"Info.plist": plistlib.dumps(self.plist), "SchoolManager": self.binary, **self.extra}
        with tempfile.TemporaryDirectory() as tmp:
            package = Path(tmp) / "fixture"
            if kind == "ipa" or info.get("standaloneTest"):
                root = "Payload/" if kind == "ipa" else ""
                with zipfile.ZipFile(package, "w") as archive:
                    for name, value in files.items():
                        item = zipfile.ZipInfo(root + "SchoolManager.app/" + name)
                        item.external_attr = self.mode << 16
                        archive.writestr(item, value)
            else:
                with tarfile.open(package, "w:gz") as archive:
                    for name, value in files.items():
                        item = tarfile.TarInfo("./SchoolManager.app/" + name)
                        item.mode, item.size = self.mode, len(value)
                        archive.addfile(item, io.BytesIO(value))
            return apple(package, kind, info)

    def test_testing_zips_pin_the_embedded_bundle_on_both_apple_platforms(self):
        self.plist["SchoolManagerBuildChannel"] = "development"
        for kind, platform in (("ipa", "iPhoneOS"), ("simulator", "iPhoneSimulator")):
            with self.subTest(format=kind):
                self.plist["CFBundleSupportedPlatforms"] = [platform]
                self.extra = {"main.jsbundle": b"fixture", **CATALOGS}
                with self.assertRaisesRegex(ValueError, "Expo configuration"):
                    self.inspect(kind, STANDALONE)
                self.extra["Expo.plist"] = plistlib.dumps({"EXUpdatesEnabled": True})
                with self.assertRaisesRegex(ValueError, "disable Apple OTA"):
                    self.inspect(kind, STANDALONE)
                self.extra["Expo.plist"] = plistlib.dumps({"EXUpdatesEnabled": False})
                self.assertEqual(self.inspect(kind, STANDALONE)["platform"], platform)
                del self.extra["main.jsbundle"]
                with self.assertRaisesRegex(ValueError, "standalone"):
                    self.inspect(kind, STANDALONE)

    def test_shortcut_phrases_and_titles_are_shipped_in_both_languages(self):
        for resource in CATALOGS:
            with self.subTest(resource=resource):
                del self.extra[resource]
                with self.assertRaisesRegex(ValueError, "shortcut catalog"):
                    self.inspect("ipa")
                self.extra[resource] = b""
                with self.assertRaisesRegex(ValueError, "shortcut catalog"):
                    self.inspect("ipa")
                self.extra[resource] = CATALOGS[resource]

    def test_device_and_simulator_are_not_interchangeable(self):
        self.assertTrue(self.inspect("ipa")["unsigned"])
        with self.assertRaisesRegex(ValueError, "platform"):
            self.inspect("simulator")
        self.plist["CFBundleSupportedPlatforms"] = ["iPhoneSimulator"]
        self.assertEqual(self.inspect("simulator")["platform"], "iPhoneSimulator")
        with self.assertRaisesRegex(ValueError, "platform"):
            self.inspect("ipa")

    def test_stale_signed_and_debug_archives_are_rejected(self):
        self.extra["embedded.mobileprovision"] = b"unexpected"
        with self.assertRaisesRegex(ValueError, "signature"):
            self.inspect("ipa")
        self.extra.clear()
        with self.assertRaisesRegex(ValueError, "standalone"):
            self.inspect("ipa")
        self.plist["SchoolManagerBuildRevision"] = "0" * 40
        with self.assertRaisesRegex(ValueError, "identity"):
            self.inspect("ipa")

    def test_binary_requires_executable_permissions_and_arm64(self):
        self.mode = 0o644
        with self.assertRaisesRegex(ValueError, "executable"):
            self.inspect("ipa")
        self.mode, self.binary = 0o755, b"wrong"
        with self.assertRaisesRegex(ValueError, "arm64"):
            self.inspect("ipa")
        self.assertTrue(arm64(struct.pack(">III", 0xCAFEBABE, 1, 0x0100000C) + bytes(16)))
        self.assertFalse(arm64(struct.pack(">III", 0xCAFEBABE, 1, 0x01000007) + bytes(16)))


class AndroidSigning(unittest.TestCase):
    def test_only_the_release_template_changes(self):
        from native_packages import APP
        from sign_android import unsigned_template
        with tarfile.open(APP / "node_modules/expo/template.tgz") as template:
            source = template.extractfile("package/android/app/build.gradle").read().decode()
        edited = unsigned_template(source)
        self.assertEqual(edited.count("signingConfig signingConfigs.debug"), 1)
        self.assertIn("signingConfig null", edited)
        with self.assertRaises(ValueError):
            unsigned_template(edited)


class AndroidPackages(unittest.TestCase):
    def setUp(self):
        self.files = ["lib/" + abi + "/libreactnative.so" for abi in ABIS] + ["assets/index.android.bundle"]
        self.permission = '<uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES"/>'
        self.xml = f"""<manifest xmlns:android="http://schemas.android.com/apk/res/android"
            package="{INFO["packageIdentifier"]}" android:versionCode="20" android:versionName="1.1.0">
            <uses-sdk android:minSdkVersion="24"/>{self.permission}
            <application>
                <meta-data android:name="expo.modules.updates.UPDATES_CONFIGURATION_REQUEST_HEADERS_KEY"
                           android:value="{{&quot;expo-channel-name&quot;:&quot;release&quot;}}"/>
                <meta-data android:name="it.xcenter.schoolmanager.variant" android:value="sm-direct"/>
                <meta-data android:name="it.xcenter.schoolmanager.channel" android:value="sm-stable"/>
                <meta-data android:name="it.xcenter.schoolmanager.revision" android:value="sm-{INFO["commit"]}"/>
            </application>
        </manifest>"""

    def test_direct_and_store_only_accept_the_correct_permissions(self):
        self.assertTrue(android_metadata(self.xml, self.files, "apk", INFO)["universal"])
        store = self.xml.replace("sm-direct", "sm-store")
        files = ["base/" + name for name in self.files]
        with self.assertRaisesRegex(ValueError, "permission"):
            android_metadata(store, files, "aab", INFO)
        self.assertEqual(android_metadata(store.replace(self.permission, ""), files, "aab", INFO)["minSdk"], 24)

    def test_apkanalyzer_prints_literal_quotes_in_the_expo_header(self):
        printed = self.xml.replace("&quot;", '"')
        self.assertEqual(android_metadata(printed, self.files, "apk", INFO)["minSdk"], 24)
        with self.assertRaisesRegex(ValueError, "update channel"):
            android_metadata(self.xml.replace("release", "beta"), self.files, "apk", INFO)
        with self.assertRaisesRegex(ValueError, "duplicate"):
            android_metadata(self.xml.replace("<application>", '<application><meta-data '
                             'android:name="it.xcenter.schoolmanager.channel" android:value="sm-beta"/>'),
                             self.files, "apk", INFO)

    def test_unrelated_malformed_android_xml_still_fails(self):
        from xml.etree.ElementTree import ParseError
        with self.assertRaises(ParseError):
            android_metadata(self.xml.replace("sm-direct", '{"other":"value"}'), self.files, "apk", INFO)

    def test_architecture_revision_and_debug_mismatches(self):
        with self.assertRaisesRegex(ValueError, "architectures"):
            android_metadata(self.xml, self.files[1:], "apk", INFO)
        with self.assertRaisesRegex(ValueError, "revision"):
            android_metadata(self.xml, self.files, "apk", {**INFO, "commit": "1" * 40})
        with self.assertRaisesRegex(ValueError, "Debuggable"):
            android_metadata(self.xml.replace("<application>", '<application android:debuggable="true">'),
                             self.files, "apk", INFO)

    def test_debug_untrusted_and_multiple_signers_rejected(self):
        digest = "f1" * 32
        report = "Signer #1 certificate SHA-256 digest: " + digest
        self.assertEqual(certificate(report, "apk", digest, False), digest)
        aab = "Signer #1:\nCertificate #1:\n  SHA256: " + ":".join(["F1"] * 32)
        self.assertEqual(certificate(aab, "aab", digest, False), digest)
        for text, expected in [(report, ""), (report, "a" * 64), (report + "\n" + report, digest),
                               ("Signer #1 certificate DN: CN=Android Debug\n" + report, digest)]:
            with self.assertRaises(ValueError):
                certificate(text, "apk", expected, False)

    def test_build_tools_37_reports_the_apk_certificate_by_scheme(self):
        digest = "f1" * 32
        cert = "V2 Signer: certificate SHA-256 digest: " + digest
        key = "V2 Signer: public key SHA-256 digest: " + "ab" * 32
        report = "Number of signers: 1\n" + cert + "\n" + key
        self.assertEqual(certificate(report, "apk", "", True), digest)
        self.assertEqual(certificate(report, "apk", digest, False), digest)

        with self.assertRaisesRegex(ValueError, "changed"):
            certificate(report, "apk", "ab" * 32, False)
        with self.assertRaisesRegex(ValueError, "debug signer"):
            certificate("V2 Signer: certificate DN: CN=Android Debug\n" + report, "apk", digest, False)

        for invalid in (
            key, cert.replace("V2", "Source Stamp"), report.replace("signers: 1", "signers: 2"),
            report + "\n" + cert, report + "\n" + cert.replace("V2 Signer:", "Signer #2"),
            report + "\n" + cert.replace("V2", "Unknown"), report.replace(digest, digest[:-1]),
        ):
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                certificate(invalid, "apk", "", True)

    def test_testing_android_variants_must_work_without_a_server_or_ota(self):
        dev = self.xml.replace(self.permission, "").replace("sm-direct", "sm-development")
        dev = dev.replace("sm-stable", "sm-development").replace("release", "development")
        setting = '<meta-data android:name="expo.modules.updates.ENABLED" android:value="false"/>'
        xml = dev.replace("<application>", "<application>" + setting)
        for kind, prefix in (("apk", ""), ("aab", "base/")):
            with self.subTest(format=kind):
                files = [prefix + name for name in self.files]
                self.assertEqual(android_metadata(xml, files, kind, STANDALONE)["minSdk"], 24)
                with self.assertRaisesRegex(ValueError, "disable Android OTA"):
                    android_metadata(dev, files, kind, STANDALONE)
                with self.assertRaisesRegex(ValueError, "standalone"):
                    android_metadata(xml, files[:-1], kind, STANDALONE)
                with self.assertRaisesRegex(ValueError, "Debuggable"):
                    android_metadata(xml.replace("<application>", '<application android:debuggable="true">'),
                                     files, kind, STANDALONE)


if __name__ == "__main__":
    unittest.main()
