#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
"""Sign only the selected Android package on a hosted release runner."""
import argparse
import base64
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

from native_packages import APP, require, sdk_tool


def unsigned_template(contents):
    # Expo deliberately gives new projects the debug key as an example.
    # Do not let Gradle see the release credentials or sign the release.
    section = "        release {"
    marker = "            signingConfig signingConfigs.debug"
    start, found, release = contents.partition(section)
    require(found and release.count(marker) == 1 and marker in start, "Review the installed Expo signing template")
    return start + section + release.replace(marker, "            signingConfig null")


def sign(kind, source, output):
    values = {name: os.environ.pop(name, "") for name in (
        "ANDROID_KEYSTORE_BASE64", "ANDROID_KEY_ALIAS", "ANDROID_STORE_PASSWORD", "ANDROID_KEY_PASSWORD",
    )}
    require(all(values.values()), "Missing release signing secrets. No signing key will be generated.")
    with tempfile.TemporaryDirectory(dir=os.environ["RUNNER_TEMP"]) as folder:
        store = Path(folder) / "signing.jks"
        with store.open("xb") as file:
            os.fchmod(file.fileno(), 0o600)
            file.write(base64.b64decode("".join(values["ANDROID_KEYSTORE_BASE64"].split()), validate=True))
        env = {**os.environ, "STORE_PASS": values["ANDROID_STORE_PASSWORD"], "KEY_PASS": values["ANDROID_KEY_PASSWORD"]}
        if kind == "apk":
            aligned = Path(folder) / "aligned.apk"
            subprocess.run([sdk_tool("zipalign"), "-P", "16", "-f", "4", source, aligned], check=True)
            subprocess.run([sdk_tool("apksigner"), "sign", "--ks", store, "--ks-key-alias",
                            values["ANDROID_KEY_ALIAS"], "--ks-pass", "env:STORE_PASS", "--key-pass", "env:KEY_PASS",
                            "--v4-signing-enabled", "false", "--out", output, aligned], check=True, env=env)
        else:
            subprocess.run(["jarsigner", "-keystore", store, "-storepass:env", "STORE_PASS", "-keypass:env",
                            "KEY_PASS", "-signedjar", output, source, values["ANDROID_KEY_ALIAS"]],
                           check=True, env=env)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("task", choices=["prepare", "apk", "aab"])
    args = parser.parse_args()
    project = APP / "android/app"
    if args.task == "prepare":
        build = project / "build.gradle"
        build.write_text(unsigned_template(build.read_text()))
        return

    kind = args.task
    debug = os.environ["APP_CHANNEL"] == "development"
    variant = "debug" if debug else "release"
    target = "apk" if kind == "apk" else "bundle"
    files = list((project / "build/outputs" / target / variant).glob("*." + kind))
    require(len(files) == 1, "Expected exactly one Android artifact")
    output = Path(os.environ["CANDIDATE"])
    require(not output.exists() and output.suffix == "." + kind, "Unexpected artifact path")
    if debug:
        require(kind == "apk", "Development clients only ship as APKs")
        shutil.copyfile(files[0], output)
    else:
        sign(kind, files[0], output)


if __name__ == "__main__":
    main()
