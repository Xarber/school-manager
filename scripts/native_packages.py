#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
"""Inspect release archives in place. Never install, run, or extract an app."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import plistlib
import re
import shutil
import stat
import struct
import subprocess
import tarfile
import xml.etree.ElementTree as ET
import zipfile


ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "app"
ANDROID = "{http://schemas.android.com/apk/res/android}"
ABIS = {"arm64-v8a", "armeabi-v7a", "x86", "x86_64"}
BUNDLETOOL = "a099cfa1543f55593bc2ed16a70a7c67fe54b1747bb7301f37fdfd6d91028e29"
# Public certificate from Expo 58.1.5's template.tgz, never a distribution identity.
TEST_SIGNER = "fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def command(*args):
    return subprocess.check_output(args, text=True, timeout=300, env={**os.environ, "LC_ALL": "C"})


def sha256(file):
    with file.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def sdk_tool(name):
    if shutil.which(name):
        return name
    sdk = Path(os.environ["ANDROID_HOME"])
    if name == "apkanalyzer":
        return sdk / "cmdline-tools/latest/bin/apkanalyzer"
    versions = [item for item in (sdk / "build-tools").iterdir()
                if re.fullmatch(r"\d+\.\d+\.\d+", item.name) and (item / name).is_file()]
    require(versions, "Missing Android SDK tool " + name)
    return max(versions, key=lambda item: tuple(map(int, item.name.split(".")))) / name


def android_metadata(xml, files, kind, info):
    channel = "release" if info["channel"] == "stable" else info["channel"]
    headers = json.dumps({"expo-channel-name": channel}, separators=(",", ":"))
    if kind == "apk":
        # apkanalyzer prints embedded JSON quotes literally. Escape only the
        # exact request header emitted by app.config.js, never arbitrary XML.
        literal = 'android:value="' + headers + '"'
        xml = xml.replace(literal, literal.replace(headers, headers.replace('"', "&quot;")))
    doc = ET.fromstring(xml)
    require(doc.get("package") == info["packageIdentifier"], "Wrong Android package")
    require(doc.get(ANDROID + "versionCode") == str(info["number"])
            and doc.get(ANDROID + "versionName") == info["version"], "Wrong Android version")
    application = doc.find("application")
    require(application is not None, "Missing application")
    metadata = {}
    for node in application.findall("meta-data"):
        name = node.get(ANDROID + "name")
        require(name and name not in metadata, "Missing or duplicate Android metadata name")
        metadata[name] = node.get(ANDROID + "value")
    require(metadata.get("expo.modules.updates.UPDATES_CONFIGURATION_REQUEST_HEADERS_KEY") == headers,
            "Incorrect Android update channel")
    dev = info["channel"] == "development"
    variant = "development" if dev else "store" if kind == "aab" else "direct"
    for field, value in (("revision", info["commit"]), ("channel", info["channel"]), ("variant", variant)):
        require(metadata.get("it.xcenter.schoolmanager." + field) == "sm-" + value, "Incorrect Android " + field)
    permissions = {node.get(ANDROID + "name") for node in doc.findall("uses-permission")}
    require(("android.permission.REQUEST_INSTALL_PACKAGES" in permissions) == (variant == "direct"),
            "Wrong installer permission for " + variant)
    prefix = "base/" if kind == "aab" else ""
    if info.get("standaloneTest"):
        require(metadata.get("expo.modules.updates.ENABLED") == "false", "Testing must disable Android OTA")
    if not dev or info.get("standaloneTest"):
        require(application.get(ANDROID + "debuggable", "false") == "false", "Debuggable release")
        require(prefix + "assets/index.android.bundle" in files, "Missing standalone Android bundle")
    abis = {name[len(prefix):].split("/")[1] for name in files
            if name.startswith(prefix + "lib/") and name.endswith("/libreactnative.so")}
    require(ABIS.issubset(abis), "Missing Android architectures")
    minimum = int(doc.find("uses-sdk").attrib[ANDROID + "minSdkVersion"])
    require(minimum >= 21, "Invalid minimum SDK")
    return {"minSdk": minimum, "universal": kind == "apk", "architectures": sorted(abis)}


def certificate(report, kind, expected, development):
    if kind == "apk":
        # Build Tools 37 labels the certificate by scheme. Keep the public key
        # digest separate and reject additional certificates, even unfamiliar ones.
        lines = report.splitlines()
        counts = [line for line in lines if line.startswith("Number of signers:")]
        require(not counts or counts == ["Number of signers: 1"], "Expected one APK signer")
        fingerprints = [line for line in lines if "certificate SHA-256 digest:" in line]
        require(len(fingerprints) == 1, "Expected one APK signing certificate")
        matches = re.findall(r"^(?:Signer #1|V2 Signer:) certificate SHA-256 digest:\s*([0-9a-fA-F:]+)$",
                             fingerprints[0])
    else:
        matches = re.findall(r"^\s*SHA256:\s*([0-9a-fA-F:]+)$", report, re.M)
        require(len(re.findall(r"^Signer #\d+", report, re.M)) == 1, "Expected one bundle signer")
        matches = matches[:1]  # The remaining certificates belong to its chain.
    require(len(matches) == 1, "Missing or unexpected signing certificates")
    actual = matches[0].lower().replace(":", "")
    require(re.fullmatch(r"[a-f0-9]{64}", actual), "Invalid certificate fingerprint")
    if not development:
        require(not re.search(r"CN\s*=\s*Android Debug", report, re.I), "Refusing an Android debug signer")
        require(actual == expected.strip().lower().replace(":", ""), "Release certificate is missing or changed")
    return actual


def android(path, kind, info):
    with zipfile.ZipFile(path) as archive:
        files = archive.namelist()
        require(len(files) == len(set(files)) and not archive.testzip(), "Corrupt or ambiguous Android archive")
    expected = os.getenv("ANDROID_APP_SIGNING_SHA256", "")
    if kind == "apk":
        command(sdk_tool("zipalign"), "-c", "-P", "16", "4", path)
        report = command(sdk_tool("apksigner"), "verify", "--verbose", "--print-certs", path)
        xml = command(sdk_tool("apkanalyzer"), "manifest", "print", path)
    else:
        bundletool = Path(os.environ["BUNDLETOOL_JAR"])
        require(sha256(bundletool) == BUNDLETOOL, "Unexpected bundletool binary")
        command("java", "-jar", bundletool, "validate", "--bundle=" + str(path))
        xml = command("java", "-jar", bundletool, "dump", "manifest", "--bundle=" + str(path))
        verified = command("jarsigner", "-verify", path)
        require("jar verified." in verified and "unsigned entries" not in verified, "AAB signature incomplete")
        report = command("keytool", "-printcert", "-jarfile", path)
        expected = os.getenv("ANDROID_UPLOAD_SHA256") or expected
    signer = certificate(report, kind, expected, info["channel"] == "development")
    if info.get("standaloneTest"):
        require(signer == TEST_SIGNER, "Unexpected Android test signer")
    return {**android_metadata(xml, files, kind, info), "certificate": signer}


def arm64(header):
    if len(header) < 8:
        return False
    if header[:4] == b"\xcf\xfa\xed\xfe":
        return struct.unpack_from("<I", header, 4)[0] == 0x0100000C
    fat = {b"\xca\xfe\xba\xbe": 20, b"\xca\xfe\xba\xbf": 32}.get(header[:4])
    if not fat:
        return False
    count = struct.unpack_from(">I", header, 4)[0]
    return (0 < count <= 32 and 8 + count * fat <= len(header)
            and any(struct.unpack_from(">I", header, 8 + i * fat)[0] == 0x0100000C for i in range(count)))


def apple_files(entries, read, kind, info):
    device = kind == "ipa"
    pattern = (r"Payload/" if device else "") + r"[^/]+\.app/Info\.plist"
    plists = [name for name in entries if re.fullmatch(pattern, name)]
    require(len(plists) == 1, "Expected exactly one top-level application bundle")
    root = plists[0][:-len("Info.plist")]
    plist = plistlib.loads(read(plists[0], 1024 * 1024))
    platform = "iPhoneOS" if device else "iPhoneSimulator"
    require(plist["CFBundleSupportedPlatforms"] == [platform], "Apple platform mismatch")
    require(plist["CFBundleIdentifier"] == info["packageIdentifier"], "Wrong Apple bundle identifier")
    require(plist["CFBundleShortVersionString"] == info["version"] and
            plist["CFBundleVersion"] == str(info["number"]), "Wrong Apple build version")
    require(plist["SchoolManagerBuildRevision"] == info["commit"] and
            plist["SchoolManagerBuildChannel"] == info["channel"], "Apple build identity mismatch")
    executable = root + plist["CFBundleExecutable"]
    require(entries.get(executable, 0) & 0o111 and arm64(read(executable, 4096)), "Missing executable or arm64 slice")
    require(re.fullmatch(r"\d{1,3}(?:\.\d+){0,2}", plist["MinimumOSVersion"]), "Invalid minimum Apple OS")
    if info.get("standaloneTest"):
        require(root + "Expo.plist" in entries, "Missing Expo configuration")
        expo = plistlib.loads(read(root + "Expo.plist", 1024 * 1024))
        require(expo.get("EXUpdatesEnabled") is False, "Testing must disable Apple OTA")
    if info["channel"] != "development" or info.get("standaloneTest"):
        require(root + "main.jsbundle" in entries, "Missing standalone JavaScript bundle")
        for language in ("en", "it"):
            for table in ("AppShortcuts", "Localizable"):
                catalog = f"{language}.lproj/{table}.strings"
                require(root + catalog in entries and read(root + catalog, 1),
                        f"Missing or empty shortcut catalog {catalog}")
    if device:
        require(root + "_CodeSignature/CodeResources" not in entries and root + "embedded.mobileprovision" not in entries,
                "Unexpected signature or profile in the unsigned IPA")
    return {"minimum": plist["MinimumOSVersion"], "platform": platform, "unsigned": device, "arm64": True}


def apple(path, kind, info):
    if kind == "ipa" or info.get("standaloneTest"):
        with zipfile.ZipFile(path) as archive:
            entries = {item.filename: item.external_attr >> 16 for item in archive.infolist() if not item.is_dir()}
            require(len(archive.namelist()) == len(set(archive.namelist())) and not archive.testzip(), "Invalid Apple ZIP")

            def read(name, limit):
                with archive.open(name) as stream:
                    return stream.read(limit)

            return apple_files(entries, read, kind, info)

    with tarfile.open(path, "r:gz") as archive:
        files = {f.name.removeprefix("./"): f for f in archive.getmembers() if f.isfile()}
        entries = {name: stat.S_IMODE(item.mode) for name, item in files.items()}

        def read(name, limit):
            with archive.extractfile(files[name]) as stream:
                return stream.read(limit)

        return apple_files(entries, read, kind, info)


def testing_package(directory, kind):
    # The manual testing jobs each build one format. They do not have a
    # release context and must never create a release validation receipt.
    config = json.loads((APP / "app.json").read_text())["expo"]
    revision = command("git", "-C", ROOT, "rev-parse", "HEAD").strip()
    require(revision == os.environ["BUILD_COMMIT"], "Wrong testing revision")
    build = int(os.environ["BUILD_NUMBER"])
    suffix = {"ipa": "ios-unsigned.ipa", "simulator": "ios-simulator.app.zip",
              "apk": "android-test-key.apk", "aab": "android-test-key.aab"}[kind]
    name = f"SchoolManager-{config['version']}-testing-{build}-{revision[:12]}-{suffix}"
    package = directory / name
    require(package.is_file() and set(directory.iterdir()) == {package}, "Unexpected testing artifacts")
    is_android = kind in ("apk", "aab")
    info = {
        "commit": revision, "version": config["version"], "number": build,
        "packageIdentifier": config["android"]["package"] if is_android else config["ios"]["bundleIdentifier"],
        "channel": "development", "standaloneTest": True,
    }
    inspect = android if is_android else apple
    result = inspect(package, kind, info)
    print("Validated testing package", name, json.dumps(result, sort_keys=True))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--testing", choices=("ipa", "simulator", "apk", "aab"))
    args = parser.parse_args()
    if args.testing:
        testing_package(args.directory, args.testing)
        return
    info = json.loads((APP / "constants/BuildInfo.json").read_text())
    require(info["commit"] == command("git", "-C", ROOT, "rev-parse", "HEAD").strip(), "Wrong revision")
    reports = {}
    for kind in info["formats"]:
        name = command("node", "-e",
                       "const {fileName}=require('./app/scripts/ci/build-context');"
                       "console.log(fileName(require('./app/constants/BuildInfo.json'), process.argv[1]))",
                       kind).strip()
        file = args.directory / name
        require(file.is_file() and 0 < file.stat().st_size <= 2_000_000_000, "Missing or oversized " + name)
        inspect = android if kind in ("apk", "aab") else apple
        reports[kind] = {"name": name, "size": file.stat().st_size, "sha256": sha256(file), **inspect(file, kind, info)}
    require({path.name for path in args.directory.iterdir()} == {r["name"] for r in reports.values()},
            "Unexpected files in release artifacts")
    receipt = {"revision": info["commit"], "build": info["number"], "artifacts": reports}
    (args.directory.parent / "validated.json").write_text(json.dumps(receipt, indent=2) + "\n")
    print("Validated", info["tag"], info["commit"], ", ".join(reports))


if __name__ == "__main__":
    main()
