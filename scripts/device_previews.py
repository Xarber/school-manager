#!/usr/bin/env python3
"""Exercise only ephemeral School Manager preview installs on hosted runners."""
# SPDX-License-Identifier: AGPL-3.0-only
from __future__ import annotations

import filecmp
import hashlib
import json
import os
from pathlib import Path
import plistlib
import re
import subprocess
import sys
from tempfile import TemporaryDirectory
import time
from xml.etree import ElementTree

from simulator_ui import exercise

PACKAGE = "com.xarber.schoolmanager"
APP = Path(__file__).resolve().parents[1] / "app"
DEVICES = {"iphone": "iPhone", "ipad": "iPad", "androidPhone": "pixel_7", "androidTablet": "pixel_tablet"}


def run(*args, timeout=120, required=True):
    process = subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=timeout)
    if required and process.returncode:
        reason = process.stderr or process.stdout
        raise RuntimeError(f"{args[0]} failed: {reason.decode(errors='replace')[-350:]}")
    return process.stdout if not process.returncode else b""


def wait_for(check, reason, seconds=90):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        value = check()
        if value:
            return value
        time.sleep(0.65)
    raise RuntimeError(reason)


def validate_runner(env, device):
    required = {
        "GITHUB_ACTIONS": "true", "RUNNER_ENVIRONMENT": "github-hosted",
        "GITHUB_EVENT_NAME": "workflow_dispatch", "GITHUB_REF": "refs/heads/testing",
        "GITHUB_REPOSITORY": "Xarber/school-manager", "APP_CHANNEL": "development", "APP_VARIANT": "development",
    }
    if device not in DEVICES or any(env.get(k) != value for k, value in required.items()):
        raise RuntimeError("Only the manual testing workflow may operate a preview device.")


def failed_preview(device, capture):
    """Keep only the last isolated preview frame, separate from the tour."""
    try:
        validate_runner(os.environ, device)
        frame = capture()
        if not frame.startswith(b"\x89PNG\r\n\x1a\n") or len(frame) > 12_000_000:
            print("No diagnostic screen: invalid or oversized PNG", file=sys.stderr)
            return
        target = Path(os.environ["RUNNER_TEMP"]) / (device + "-preview.png")
        with target.open("xb") as file:
            file.write(frame)
    except (OSError, KeyError, RuntimeError, subprocess.SubprocessError) as error:
        # A failed capture must not hide the report from the actual test.
        print("No diagnostic screen:", type(error).__name__, file=sys.stderr)


def school_images(device, read):
    """Keep the isolated native feed and directory views outside the tour."""
    validate_runner(os.environ, device)
    for scene in ("light", "dark", "feed", "class-posts", "notices"):
        frame = read("schools-" + scene + ".png")
        if not frame.startswith(b"\x89PNG\r\n\x1a\n") or not 1024 < len(frame) <= 12_000_000:
            raise RuntimeError(f"Missing or invalid {device} {scene} school capture")
        target = Path(os.environ["RUNNER_TEMP"]) / f"{device}-schools-{scene}.png"
        with target.open("xb") as file:
            file.write(frame)


def check_media(manifest, directory):
    # Validate the image read back through the app's attachment adapter
    # against the independent capture, never a path supplied in the receipt.
    receipt = manifest.get("media") or {}
    source = manifest["captures"][-1]["file"]
    size = receipt.get("jpegBytes")
    playback = [receipt.get(field) for field in ("audioMs", "videoMs")]
    if (receipt.get("source") != source or type(size) is not int or size < 4
            or any(type(ms) is not int or not 100 <= ms <= 1200 for ms in playback)
            or receipt.get("sha256") != hashlib.sha256((directory / source).read_bytes()).hexdigest()):
        raise ValueError("Missing or invalid media round trip")
    print("Native attachment read, JPEG conversion and cache cleanup passed:", size, "bytes", flush=True)
    print("Audio and video playheads (ms), decoded 128x72 frame:", *playback, flush=True)


def await_manifest(device, read, directory=None, probe=None):
    # A slow simulator can still be writing images when the old fixed
    # deadline expires. Only new files and forward progress buy more time.
    # The emulator's reader crosses adb, so keep its original polling cost.
    stages = ("reading photo", "converting photo", "playing voice", "playing video", "saving receipt")
    started = last_progress = time.monotonic()
    images = stage = 0
    while True:
        problem = read("capture-error.txt")
        if problem:
            raise RuntimeError("Preview failed: " + problem[:120].decode(errors="replace"))
        data = read("screenshots.json")
        if data and data.strip().endswith(b"}"):
            return json.loads(data)

        now = time.monotonic()
        if now - started >= 480 or now - last_progress >= 180:
            raise RuntimeError("No completed screenshot manifest for " + device)
        if directory is not None:
            count = sum(1 for _ in directory.glob(f"tour-*-{device}-*.png"))
            marker = read("media-step.txt").decode(errors="replace")
            position = stages.index(marker) + 1 if marker in stages else 0
            if count > images or position > stage:
                images, stage = max(images, count), max(stage, position)
                last_progress = now
                label = stages[stage - 1] if stage else "capturing"
                print(f"{device}: {images} images, {label} at {now - started:.1f}s", flush=True)
            elif probe and stage and now - last_progress >= 90 and now - started < 450:
                # The last failure frame already showed the next screen.
                # Sample the simulator once while there is time to recover.
                # A display response is never proof of a conversion.
                print(f"{device}: checking the display during {stages[stage - 1]}", flush=True)
                try:
                    probe()
                except (OSError, RuntimeError, subprocess.TimeoutExpired) as error:
                    print("Simulator display unavailable:", type(error).__name__, flush=True)
                probe = None
        time.sleep(0.65)


def collect(device, read, directory=None, probe=None):
    output = Path(os.environ["RUNNER_TEMP"]) / device
    output.mkdir(exist_ok=False)
    manifest = await_manifest(device, read, directory, probe)
    for details in manifest["captures"]:
        name = details["file"]
        if not re.fullmatch(r"tour-[a-zA-Z]+-" + device + r"-(light|dark)-(en|it)\.png", name):
            raise ValueError(f"Unexpected image for {device}")
        with (output / name).open("xb") as file:
            file.write(read(name))
    check_media(manifest, output)
    (output / "screenshots.json").write_text(json.dumps(manifest), encoding="utf-8")
    subprocess.run(["node", "scripts/ci/device-results.js", device], cwd=APP, check=True)


def choose_simulator(devices, product):
    versions = {runtime: tuple(map(int, match.group(1).split("-"))) for runtime in devices
                if (match := re.search(r"\.iOS-(\d+(?:-\d+)*)$", runtime))}
    for runtime in sorted(versions, key=versions.get, reverse=True):
        models = [item for item in devices[runtime] if item.get("isAvailable") and item["name"].startswith(product)]
        if models:
            # Prefer a standard screen over the Max or mini on the same runtime.
            return min(models, key=lambda item: (len(item["name"]), item["name"]))
    raise RuntimeError(f"No installed iOS runtime with {product} support")


def app_container(simctl, uid, kind):
    # A busy simulator may answer the install before it can locate
    # the bundle. Retrying this lookup never starts a second install.
    args = ("get_app_container", uid, PACKAGE, kind)
    try:
        result = simctl(*args, timeout=60)
    except subprocess.TimeoutExpired:
        print(f"Waiting for the {kind} container to become available", flush=True)
        result = simctl(*args, timeout=120)
    location = Path(result.decode().strip())
    if not location.is_absolute():
        raise RuntimeError(f"No simulator {kind} container for the application")
    return location


def installed_app(simctl, uid, bundle, *, documents=False, can_restart=False):
    # On a cold runner installd can outlive the client waiting for it.
    # Check the result before attempting to open a partially copied app.
    print("Installing simulator app", flush=True)
    try:
        simctl("install", uid, bundle, timeout=360)
    except subprocess.TimeoutExpired:
        print("Install timed out. Checking whether the package was committed.", flush=True)

    def containers():
        verify_installed_app(app_container(simctl, uid, "app"), bundle)
        if documents:
            return app_container(simctl, uid, "data") / "Documents"

    try:
        return containers()
    except subprocess.TimeoutExpired:
        # Both lookups stalled before launch. Only restart a simulator
        # we booted ourselves. Never reinstall or repeat a started test.
        if not can_restart:
            raise
        print("Container lookup stalled. Restarting the same simulator once.", flush=True)
        simctl("shutdown", uid, timeout=90)
        simctl("bootstatus", uid, "-b", timeout=420)
        return containers()


def verify_installed_app(installed, bundle):
    with (installed / "Info.plist").open("rb") as file:
        info = plistlib.load(file)
    if info.get("CFBundleIdentifier") != PACKAGE or info.get("CFBundleSupportedPlatforms") != ["iPhoneSimulator"]:
        raise RuntimeError("Unexpected simulator application")
    js = installed / "main.jsbundle"
    if not js.is_file() or not filecmp.cmp(js, bundle / js.name, shallow=False):
        raise RuntimeError("The simulator did not install the embedded bundle")
    expected = {"IconDefault", "IconExams", "IconRainbow", "IconRedgradient"}
    for family in ("CFBundleIcons", "CFBundleIcons~ipad"):
        icons = info.get(family, {}).get("CFBundleAlternateIcons", {})
        if not expected.issubset(icons):
            raise RuntimeError(f"Missing alternate icons in {family}")
    print("Verified installed simulator app and embedded bundle", flush=True)


def launch_preview(simctl, uid, directory):
    def started():
        return any(directory.glob("tour-*.png")) or any(
            (directory / name).exists() for name in (
                "launcher.txt", "launcher-step.txt", "media-step.txt", "screenshots.json", "capture-error.txt"))

    if started():
        raise RuntimeError("The simulator already contains preview files.")
    try:
        simctl("launch", uid, PACKAGE, timeout=360)
    except subprocess.TimeoutExpired:
        # A client timeout can leave the app running. Give that process
        # time to produce its first file before trying one fresh launch.
        print("Launch timed out. Checking for fresh output.", flush=True)
        try:
            wait_for(started, "No preview output", 30)
        except RuntimeError:
            if not started():
                print("No files appeared. Relaunching the isolated simulator preview once.", flush=True)
                try:
                    simctl("launch", "--terminate-running-process", uid, PACKAGE, timeout=180)
                except subprocess.TimeoutExpired:
                    print("Retry timed out. Require fresh captures before accepting the result.", flush=True)


def apple_frame(simctl, uid):
    # simctl can print status text on stdout. Read only the PNG written
    # by this invocation, as in the isolated Safari installation check.
    with TemporaryDirectory(dir=os.environ["RUNNER_TEMP"]) as folder:
        frame = Path(folder) / "screen.png"
        simctl("io", uid, "screenshot", str(frame), timeout=30)
        with frame.open("rb") as file:
            return file.read(12_000_001)


def apple(device, bundle, *, launch_check=None):
    def simctl(*args, **kwargs):
        return run("xcrun", "simctl", *args, **kwargs)

    installed = json.loads(simctl("list", "devices", "available", "-j"))["devices"]
    item = choose_simulator(installed, DEVICES[device])
    uid = item["udid"]
    runtime = next(name for name, devices in installed.items() if item in devices)
    print("Simulator:", runtime, item["name"], uid, flush=True)
    try:
        # A first boot on the hosted runner can spend over six minutes
        # starting up. Keep boot and install failures distinct.
        started = time.monotonic()
        try:
            simctl("bootstatus", uid, "-b", timeout=720)
        except subprocess.TimeoutExpired as error:
            progress = (error.stdout or b"").decode(errors="replace").strip().splitlines()
            print("Last simulator boot status:", progress[-1][:160] if progress else "unavailable", flush=True)
            raise
        print(f"Simulator booted in {time.monotonic() - started:.1f} seconds", flush=True)
        directory = installed_app(simctl, uid, bundle, documents=launch_check is None,
                                  can_restart=item.get("state") == "Shutdown")
        if launch_check:
            launch_check(uid)
            return

        launcher = directory / "launcher.txt"
        step = directory / "launcher-step.txt"
        launch_preview(simctl, uid, directory)
        print("Waiting for the preview to save its captures", flush=True)
        try:
            def read(name):
                path = directory / name
                return path.read_bytes() if path.is_file() else b""

            collect(device, read, directory, lambda: apple_frame(simctl, uid))
            exercise(uid, "IconUITests", "testConfirmAppearance")
            school_images(device, read)
            result = wait_for(lambda: launcher.read_text() if launcher.is_file() else "",
                              "No alternate icon result from UIKit", 120)
            if result != "IconExams":
                raise RuntimeError(f"Alternate icon failed on {device}: {result[:70]}")
            print("Verified alternate icon selection and readback on", device, flush=True)
        except Exception:
            print("Images written before failure:", len(list(directory.glob("tour-*.png"))), flush=True)
            failed_preview(device, lambda: apple_frame(simctl, uid))
            progress = step.read_text() if step.is_file() else ""
            labels = ("awaiting foreground", "loading module", "reading default", "waiting for UIKit", "checking result")
            print("Last icon step:", progress if progress in labels else "not started", flush=True)
            raise
    finally:
        # A failed shutdown must never mask the actual installation error.
        try:
            simctl("shutdown", uid, timeout=90)
        except (RuntimeError, subprocess.TimeoutExpired) as error:
            print("Simulator cleanup warning:", error, file=sys.stderr)


def rectangle(node):
    bounds = re.fullmatch(r"\[(\d+),(\d+)]\[(\d+),(\d+)]", node.attrib["bounds"])
    if not bounds:
        raise ValueError("Invalid UI element bounds")
    x, y, right, bottom = map(int, bounds.groups())
    if x >= right or y >= bottom:
        raise ValueError("Picker control is hidden")
    return x, y, right, bottom


def coordinates(node):
    x, y, right, bottom = rectangle(node)
    return str((x + right) // 2), str((y + bottom) // 2)


def screen(adb):
    raw = adb("exec-out", "uiautomator", "dump", "/dev/tty", timeout=15, required=False)
    start = raw.find(b"<hierarchy")
    if start < 0 or b"</hierarchy>" not in raw:
        return []
    end = raw.index(b"</hierarchy>") + len(b"</hierarchy>")
    # Recycler and scroll containers can expose the next row's label
    # while its bounds are still empty. Keep scrolling until it can be
    # tapped. Duplicate hidden labels must not shadow the visible row.
    visible = []
    for node in ElementTree.fromstring(raw[start:end]).iter("node"):
        if node.get("visible-to-user") == "false" or not node.get("bounds"):
            continue
        try:
            coordinates(node)
        except ValueError:
            continue
        visible.append(node)
    return visible


def post_editor(nodes):
    """Both timelines keep the idle field at the bottom and hide Publish."""
    app = [node for node in nodes if node.get("package") == PACKAGE]
    draft = next((node for node in app if node.get("resource-id") == "school-post-draft"), None)
    if draft is None:
        return None
    if any("Pubblica" in (node.get("text"), node.get("content-desc")) for node in app):
        raise RuntimeError("The empty feed shows a Post button")
    bottom = max(rectangle(node)[3] for node in app)
    if rectangle(draft)[1] <= bottom / 2:
        raise RuntimeError("The post editor did not open below the timeline")
    return coordinates(draft)


def chat_send(nodes, *, reply=False, classroom=False):
    """Require the whole app button above the IME in the same frame."""
    action, marker = ("Pubblica", "Reply ready") if reply else ("Invia", "Draft ready")
    if classroom:
        action, marker = "Pubblica", "Class ready"
    send = None
    keyboard = None
    ready = False
    for node in nodes:
        if node.get("package") != PACKAGE:
            continue
        label = node.get("content-desc") or node.get("text", "")
        edge = re.fullmatch(r"Keyboard edge (\d+)", label)
        if edge:
            keyboard = int(edge[1])
        elif label == marker:
            ready = True
        elif label == action and node.get("enabled") == "true" and node.get("clickable") == "true":
            send = node
    if not ready or send is None or not keyboard:
        return None
    bottom = rectangle(send)[3]
    if bottom > keyboard:
        raise RuntimeError(f"Keyboard covers {action}: button bottom {bottom}, keyboard top {keyboard}")
    print(f"Chat keyboard top {keyboard}, {action} bottom {bottom} px", flush=True)
    return coordinates(send)


def private_answer(nodes):
    """Measure the focused reply, its scroll view and the keyboard together."""
    app = [node for node in nodes if node.get("package") == PACKAGE]
    controls = {node.get("resource-id"): node for node in app}
    field, board = controls.get("notice-answer"), controls.get("notice-board")
    labels = (node.get("content-desc") or node.get("text", "") for node in app)
    keyboard = next((int(edge[1]) for label in labels if (edge := re.fullmatch(r"Keyboard edge (\d+)", label))), None)
    if not keyboard or field is None or board is None or field.get("focused") != "true":
        return False
    _, top, _, bottom = rectangle(board)
    _, start, _, end = rectangle(field)
    # UI Automator clips bounds to the parent. Allow two pixels of rounding
    # when converting the 52 dp field and 70 dp board to physical pixels.
    if start < top - 1 or end > bottom + 1 or bottom > keyboard or end - start + 2 < (bottom - top) * 52 / 70:
        raise RuntimeError(f"Clipped answer {start}–{end}, board {top}–{bottom}, keyboard {keyboard}")
    print(f"Private draft inside the short board, height {end - start} of {bottom - top} px", flush=True)
    return True


def school_heights(nodes):
    labels = {}
    for node in nodes:
        if node.get("package") != PACKAGE:
            continue
        label = node.get("content-desc") or node.get("text", "")
        if label.startswith(("Not enrolled", "Suspended school")):
            raise RuntimeError("Schools displayed an unverified membership")
        if node.get("resource-id") == "school-address":
            labels["field"] = node
        elif node.get("text") == "Email istituzionale":
            labels["title"] = node
    if len(labels) != 2:
        return None
    return tuple(rectangle(labels[key])[3] - rectangle(labels[key])[1] for key in ("title", "field"))


def school_checks(adb, element):
    from android_guest import check_text_size

    element("Schools ready")

    def read_sizes():
        return wait_for(lambda: school_heights(screen(adb)), "School email field or label missing", 20)

    def shell(*args):
        return adb("shell", *args).decode().strip()

    check_text_size(shell, read_sizes, lambda: None, "School email")
    shell("input", "tap", *element("school-address"))
    shell("input", "text", "alex@campus.example")
    element("alex@campus.example")
    shell("input", "keyevent", "KEYCODE_ENTER")
    element("Schools checked")
    name = "Evergreen Academy, Verona · school.example"
    for _ in range(4):
        rows = [node for node in screen(adb) if node.get("package") == PACKAGE]
        school = next((node for node in rows if node.get("content-desc") == name), None)
        if school is not None:
            shell("input", "tap", *coordinates(school))
            shell("input", "tap", *element("school-badge-code"))
            shell("input", "text", "scuola01classe02prova003")
            shell("input", "keyevent", "KEYCODE_ENTER")
            return
        view = next((node for node in rows if node.get("scrollable") == "true"), None)
        if view is not None:
            x, top, right, bottom = rectangle(view)
            center = str((x + right) // 2)
            shell("input", "swipe", center, str(bottom - 40), center, str((top + bottom) // 2), "360")
    raise RuntimeError("Missing verified school after a report")


def picker_checks(adb):
    """Tap controls found by their accessibility labels, independent of screen size."""

    def element(label):
        def match():
            for node in screen(adb):
                if label in (node.get("content-desc"), node.get("text"), node.get("resource-id")):
                    return coordinates(node)
            return None
        return wait_for(match, "Missing control: " + label, 25)

    def tap(name):
        adb("shell", "input", "tap", *element(name))

    original = adb("shell", "pidof", PACKAGE).strip()
    if not original:
        raise RuntimeError("The Android preview has stopped")
    # This AVD is discarded with the job. A hardware keyboard alone would
    # never exercise the inset between the input and the on-screen keys.
    adb("shell", "settings", "put", "secure", "show_ime_with_hard_keyboard", "1")
    element("Draft probe")
    tap("Messaggio")
    element("Keyboard open")
    adb("shell", "input", "text", "2048")
    element("Draft ready")
    send = wait_for(lambda: chat_send(screen(adb)), "Missing active Send or keyboard edge", 25)
    adb("shell", "input", "tap", *send)
    element("Feed probe")
    wait_for(lambda: post_editor(screen(adb)), "Missing school editor", 20)
    print("Chat composer accepted the draft with the keyboard open.", flush=True)
    tap("Rispondi · @music.club")
    element("Reply open")
    adb("shell", "input", "text", "3402")
    element("Reply ready")
    post = wait_for(lambda: chat_send(screen(adb), reply=True), "Missing active Post or keyboard edge", 25)
    adb("shell", "input", "tap", *post)
    element("Class probe")
    editor = wait_for(lambda: post_editor(screen(adb)), "Missing class editor", 20)
    adb("shell", "input", "tap", *editor)
    element("Editing")
    adb("shell", "input", "text", "3721")
    element("Class ready")
    wait_for(lambda: chat_send(screen(adb), classroom=True), "Missing class Post or keyboard edge", 25)
    tap("Avvisi")
    tap("Laboratorio")
    element("Notice open")
    element("Domani ci troviamo in laboratorio 2. Portate gli appunti di lunedì.")
    tap("Post")
    element("Class ready")
    tap("Pubblica")
    print("Both editors opened at the bottom. Class draft survived the notice.", flush=True)
    element("Answer probe")
    tap("notice-answer")
    element("Answer open")
    adb("shell", "input", "text", "2406")
    element("Answer ready")
    wait_for(lambda: private_answer(screen(adb)), "Missing focused private reply or keyboard", 25)
    tap("Post")
    school_checks(adb, element)
    element("Ready")
    print("School email accepted Return and the verified school opened in dark mode.", flush=True)
    print("School reply kept its mention and accepted text with the keyboard open.", flush=True)

    tap("Probe date")
    element("android:id/button1")
    adb("shell", "input", "keyevent", "KEYCODE_BACK")
    for mode in ("date", "time"):
        tap("Probe " + mode)
        tap("android:id/button1")
        element("Selected " + mode)

    tap("Probe date")
    element("android:id/button1")
    adb("shell", "input", "keyevent", "KEYCODE_HOME")
    time.sleep(1)
    adb("shell", "am", "start", "-W", "-n", PACKAGE + "/.MainActivity")
    tap("Probe time")
    tap("android:id/button1")
    element("Selected time")
    adb("shell", "wm", "user-rotation", "lock", "1")
    try:
        time.sleep(1)
        tap("Probe date")
        tap("android:id/button1")
        element("Selected date")
    finally:
        adb("shell", "wm", "user-rotation", "free")

    for _ in range(2):
        tap("Probe document")
        wait_for(lambda: any(node.get("package", "").endswith("documentsui") for node in screen(adb)),
                 "System file picker did not appear", 25)
        adb("shell", "input", "keyevent", "KEYCODE_BACK")
        element("File cancelled")
    tap("Probe icon")
    element("Launcher restored")
    if original != adb("shell", "pidof", PACKAGE).strip():
        raise RuntimeError("Android restarted during the picker exercise")
    print("Picker cancellation, retry, confirmation, rotation, foreground return and launcher changes passed.", flush=True)


def create_emulator(sdk, device, image, temporary):
    # Older command-line tools and current emulators can disagree about
    # the default AVD directory. Give both the same private profile.
    name = "School" + device
    root = temporary / name
    home = root / ".android"
    profiles = home / "avd"
    profiles.mkdir(parents=True)
    env = dict(os.environ, ANDROID_SDK_HOME=str(root), ANDROID_USER_HOME=str(home),
               ANDROID_EMULATOR_HOME=str(home), ANDROID_AVD_HOME=str(profiles))
    path = profiles / (name + ".avd")
    subprocess.run([sdk / "cmdline-tools/latest/bin/avdmanager", "create", "avd", "-n", name,
                    "-k", image, "-d", DEVICES[device], "-p", path], env=env, check=True, input=b"no\n")
    if not (path / "config.ini").is_file():
        raise RuntimeError(f"No {device} configuration after AVD creation")
    devices = subprocess.run([sdk / "emulator/emulator", "-list-avds"], env=env,
                             stdout=subprocess.PIPE, check=True, timeout=30)
    if name not in devices.stdout.decode().splitlines():
        raise RuntimeError(f"The emulator did not find {name} in {profiles}")
    print("Verified Android profile:", name, DEVICES[device], image, flush=True)
    return name, env


def wake_emulator(adb):
    """Wait for the freshly created AVD's display service after sys.boot_completed."""
    def display():
        try:
            adb("shell", "input", "keyevent", "KEYCODE_WAKEUP", timeout=10)
            adb("shell", "wm", "dismiss-keyguard", timeout=10)
            size = adb("shell", "wm", "size", timeout=10).decode().strip()
        except (RuntimeError, subprocess.TimeoutExpired):
            return None
        return size if re.search(r"\b[1-9]\d*x[1-9]\d*\b", size) else None

    return wait_for(display, "The emulator display did not become available after boot", 75)


def android(device, package, guest=False, *, launch_check=None):
    sdk = Path(os.environ["ANDROID_HOME"])
    name, env = create_emulator(sdk, device, os.environ["PREVIEW_IMAGE"], Path(os.environ["RUNNER_TEMP"]))
    adb_path = sdk / "platform-tools/adb"
    run(adb_path, "start-server")

    def adb(*args, **kwargs):
        return run(adb_path, "-s", "emulator-5554", *args, **kwargs)

    def read(name):
        data = adb("exec-out", "run-as", PACKAGE, "cat", "files/" + name, required=False)
        return b"" if data.startswith((b"cat:", b"run-as:")) else data

    log = Path(os.environ["RUNNER_TEMP"]) / (device + ".log")
    with log.open("wb") as stream:
        emulator = subprocess.Popen([
            sdk / "emulator/emulator", "-avd", name, "-port", "5554", "-no-window", "-no-snapshot",
            "-no-audio", "-no-boot-anim", "-no-metrics", "-gpu", "swiftshader", "-cores", "2",
            # The Play image starts Chrome and Google services on first boot.
            *(["-memory", "4096"] if package is None else []),
        ], stdout=stream, stderr=subprocess.STDOUT, env=env)
        try:
            def booted():
                if emulator.poll() is not None:
                    raise RuntimeError(log.read_text(errors="replace")[-900:])
                return adb("shell", "getprop", "sys.boot_completed", required=False).strip() == b"1"

            wait_for(booted, "Android emulator did not boot", 240)
            print("Emulator:", device, wake_emulator(adb), flush=True)
            if package is None:
                from android_pwa import exercise
                exercise(adb, screen, coordinates)
                return
            if launch_check:
                # The standalone APK must install without the test-only flag.
                adb("install", package, timeout=180)
                launch_check(adb)
                return
            adb("install", "-t", package, timeout=180)
            if guest:
                from android_guest import exercise
                exercise(adb, PACKAGE, screen, coordinates, rectangle)
                return
            adb("shell", "am", "start", "-W", "-n", PACKAGE + "/.MainActivity")
            collect(device, read)
            picker_checks(adb)
            school_images(device, read)
        except Exception:
            # Never collect the entire device log or a guest's screen.
            if emulator.poll() is None:
                if package is not None and not guest and not launch_check:
                    failed_preview(device, lambda: adb("exec-out", "screencap", "-p", timeout=15))
                try:
                    crash = adb("logcat", "-d", "-b", "crash", "-t", "60", timeout=10, required=False)
                    print(crash.decode(errors="replace")[-3000:], file=sys.stderr)
                except subprocess.TimeoutExpired:
                    print("Device no longer available for crash logs", file=sys.stderr)
            raise
        finally:
            if emulator.poll() is None:
                try:
                    adb("emu", "kill", timeout=10, required=False)
                except subprocess.TimeoutExpired:
                    emulator.terminate()
                try:
                    emulator.wait(timeout=20)
                except subprocess.TimeoutExpired:
                    emulator.terminate()
                    emulator.wait(timeout=15)


if __name__ == "__main__":
    target = sys.argv[1]
    validate_runner(os.environ, target)
    if sys.argv[2:] == ["pwa"] and target == "androidPhone":
        android(target, None)
        sys.exit(0)
    binary = Path(sys.argv[2]).resolve(strict=True)
    options = sys.argv[3:]
    if options and (options != ["guest"] or target != "androidPhone"):
        raise ValueError("Invalid preview option")
    if target.startswith("android"):
        android(target, binary, guest=bool(options))
    else:
        apple(target, binary)
