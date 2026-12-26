#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
"""Regenerate the stable AltSource from a published, digest-checked device IPA."""

import argparse
import copy
import hashlib
import io
import json
import os
import plistlib
import re
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / ".github/apps.json"
APP = ROOT / "app"
REPO = "Xarber/school-manager"
API = f"https://api.github.com/repos/{REPO}"
BUNDLE = "com.xarber.schoolmanager"
TAG = re.compile(r"v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)")
MAX_IPA = 512 * 1024 * 1024


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def fetch(url, limit):
    headers = {"User-Agent": "school-manager-source"}
    if url.startswith(API + "/"):
        headers["Accept"] = "application/vnd.github+json"
        token = os.environ.get("GITHUB_TOKEN")
        if token:
            headers["Authorization"] = "Bearer " + token
    with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=45) as response:
        payload = response.read(limit + 1)
    if len(payload) > limit:
        raise ValueError("Unexpected response size")
    return payload


def stable_release(releases, tag=""):
    # Never point the stable source at a preview, mutable metadata tag or
    # a delayed event for an earlier release.
    candidates = [
        item for item in releases
        if not item["draft"] and not item["prerelease"] and item.get("published_at")
        and TAG.fullmatch(item["tag_name"])
    ]
    if not candidates:
        raise ValueError("No published stable release")
    newest = max(candidates, key=lambda item: tuple(map(int, item["tag_name"][1:].split("."))))
    if tag and tag != newest["tag_name"]:
        raise ValueError("Only the latest stable application can update this source")
    return newest


def device_asset(release):
    version = release["tag_name"]
    assets = [
        item for item in release["assets"]
        if item.get("state") == "uploaded" and item["name"].endswith(".ipa")
        and not re.search("simulator|macos", item["name"], re.I)
    ]
    if len(assets) != 1:
        raise ValueError("Expected one iOS device IPA")
    asset = assets[0]
    name = asset["name"]
    url = f"https://github.com/{REPO}/releases/download/{version}/{name}"
    if not re.fullmatch(r"[a-zA-Z0-9._-]+", name) or url != asset.get("browser_download_url"):
        raise ValueError("Unexpected download destination")
    if not 0 < asset["size"] <= MAX_IPA or not re.fullmatch(r"sha256:[0-9a-f]{64}", asset.get("digest") or ""):
        raise ValueError("Missing or invalid asset integrity metadata")
    return asset


def inspect_device(payload, asset, version):
    digest = hashlib.sha256(payload).hexdigest()
    if len(payload) != asset["size"] or "sha256:" + digest != asset["digest"]:
        raise ValueError("IPA size or SHA-256 mismatch")
    with zipfile.ZipFile(io.BytesIO(payload)) as archive:
        plists = [item for item in archive.infolist() if re.fullmatch(r"Payload/[^/]+\.app/Info\.plist", item.filename)]
        if len(plists) != 1 or plists[0].file_size > 1_000_000:
            raise ValueError("Unexpected application layout")
        info = plistlib.loads(archive.read(plists[0]))
        if info.get("CFBundleIdentifier") != BUNDLE or info.get("CFBundleShortVersionString") != version:
            raise ValueError("IPA identity does not match the release")
        if info.get("CFBundleSupportedPlatforms") != ["iPhoneOS"]:
            raise ValueError("Expected a physical-device app")
        # A new extension or a signed variant needs its own entitlement
        # inventory before it may be added to the unsigned distribution.
        for name in archive.namelist():
            if ".appex/" in name or re.fullmatch(r"Payload/[^/]+\.app/(embedded\.mobileprovision|_CodeSignature/CodeResources)", name):
                raise ValueError("Review extensions or signature and entitlements before publication")
        minimum = info["MinimumOSVersion"]
        if not re.fullmatch(r"\d+(\.\d+){0,2}", minimum):
            raise ValueError("Invalid minimum iOS version")
        privacy = {key: value for key, value in info.items() if "UsageDescription" in key}
        if any(not isinstance(value, str) or not value.strip() for value in privacy.values()):
            raise ValueError("Empty permission description")
    return {
        "buildVersion": str(info["CFBundleVersion"]), "minOSVersion": minimum, "sha256": digest,
    }, {"entitlements": [], "privacy": privacy}


def release_notes(version):
    records = [read(APP / "data/releaseDraft.json"), *read(APP / "data/publishedReleases.json")]
    record = next((entry for entry in records if entry["version"] == version), None)
    if not record or not record["details"]:
        raise ValueError("Missing reviewed release notes")
    notes = read(APP / "locales/en.json")["releaseNotes"]
    return "\n\n".join(notes[key]["title"] + "\n" + notes[key]["description"] for key in record["details"])


def screens(version, tag):
    images = read(APP / "assets/images/screenshots.json")["captures"]
    base = f"https://raw.githubusercontent.com/{REPO}/{tag}/app/assets/images/"
    return [base + item["file"] for item in images if item["device"] == "iphone" and item["locale"] == "en"
            and item["theme"] == "light" and item["version"] == version]


def regenerate(previous, release, asset, package, permissions):
    source = copy.deepcopy(previous)
    app = next(item for item in source["apps"] if item["bundleIdentifier"] == BUNDLE)
    tag = release["tag_name"]
    version = tag[1:]
    description = release_notes(version)
    entry = {
        "version": version, "date": release["published_at"], "size": asset["size"],
        "downloadURL": asset["browser_download_url"], "localizedDescription": description, **package,
    }
    # Backfilling checksums must leave the published notes for the same file intact.
    for original in app.get("versions", []):
        if (all(original.get(key) == entry[key] for key in ("version", "date", "size", "downloadURL"))
                and original.get("sha256", package["sha256"]) == package["sha256"]
                and isinstance(original.get("localizedDescription"), str) and original["localizedDescription"].strip()):
            entry["localizedDescription"] = original["localizedDescription"]
            break
    history = [item for item in app.get("versions", []) if item["version"] != version]
    if any(not TAG.fullmatch("v" + row["version"]) for row in history):
        raise ValueError("Review non-stable history before updating the source")
    history.sort(key=lambda item: tuple(map(int, item["version"].split("."))), reverse=True)
    if history and tuple(map(int, history[0]["version"].split("."))) > tuple(map(int, version.split("."))):
        raise ValueError("Refusing to downgrade the source")
    app.update({
        "version": version, "versionDate": entry["date"], "versionDescription": description,
        "size": entry["size"], "downloadURL": entry["downloadURL"], "iconURL": source["iconURL"],
        "versions": [entry, *history], "appPermissions": permissions,
    })
    captures = screens(version, tag)
    if captures:
        app["screenshots"] = captures
    elif read(APP / "data/releaseDraft.json")["version"] == version:
        raise ValueError("Missing reviewed iPhone captures for the new version")
    # Keep independently published news and version history intact.
    return source


def preserve_versions(live, proposed):
    def versions(source):
        return {(app["bundleIdentifier"], version["version"]) for app in source["apps"]
                for version in app.get("versions", [])}

    if live.get("identifier") != proposed["identifier"] or not versions(live).issubset(versions(proposed)):
        raise ValueError("Reconcile the published version history before replacing it")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true", help="Update the checked-out source after validation")
    parser.add_argument("--previous", type=Path, help="Reject a proposed source that drops live releases")
    parser.add_argument("--verify", action="store_true", help="Compare the public source to the local result")
    args = parser.parse_args()
    releases = json.loads(fetch(API + "/releases?per_page=100", 8_000_000))
    release = stable_release(releases, os.environ.get("RELEASE_TAG", ""))
    asset = device_asset(release)
    contents = fetch(asset["browser_download_url"], asset["size"])
    package, permissions = inspect_device(contents, asset, release["tag_name"][1:])
    previous = read(SOURCE)
    updated = regenerate(previous, release, asset, package, permissions)
    if args.previous:
        preserve_versions(read(args.previous), updated)
    changed = previous != updated
    if args.write and changed:
        SOURCE.write_text(json.dumps(updated, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    if args.verify:
        url = f"https://github.com/{REPO}/releases/download/0.0/apps.json"
        if json.loads(fetch(url, 4_000_000)) != updated:
            raise ValueError("The live AltSource does not match the validated metadata")
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as output:
            print("changes=" + str(changed).lower(), file=output)
    print(f"Checked {release['tag_name']}, iOS {package['minOSVersion']}, build {package['buildVersion']}, "
          f"{len(permissions['privacy'])} permission descriptions, changed={changed}")


if __name__ == "__main__":
    main()
