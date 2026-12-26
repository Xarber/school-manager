#!/usr/bin/env python3
"""Install from Chrome on an empty phone, then relaunch after disconnecting it."""
# SPDX-License-Identifier: AGPL-3.0-only
import os
from pathlib import Path
import re
import subprocess
import time

from android_guest import match_node
from installation_preview import APP, PORT, serve

CHROME = "com.android.chrome"
IMAGE = "system-images;android-35;google_apis_playstore;x86_64"
LAUNCHERS = {"com.google.android.apps.nexuslauncher", "com.android.launcher3"}


def require_phone(emulator, app, env):
    if (emulator != "1" or not app.startswith("package:") or env.get("PREVIEW_IMAGE") != IMAGE
            or env.get("EXPO_PUBLIC_API_URL") != "https://school.invalid"):
        raise RuntimeError("The Chrome check requires an isolated Play emulator with a bundled browser")


MENU = r"^(More options|Customize and control Google Chrome)$"
INSTALL = r"^(Install|Install app|Add|Add automatically|Add shortcut|Create shortcut|Add to Home screen)$"
WEBAPK = "org.chromium.webapk."


def browser_actions(nodes):
    # The landing page also has an Install link. A tap inside the page
    # cannot count as confirmation in a browser or launcher dialog.
    content = {child for node in nodes if node.get("class") == "android.webkit.WebView"
               for child in node.iter("node")}
    return [node for node in nodes if node not in content and node.get("package") in LAUNCHERS | {CHROME, "android"}]


def installation_action(nodes):
    # A sheet's title can also say "Install app". Prefer the action
    # inside a button, even if the passive heading comes first.
    candidates = browser_actions(nodes)
    buttons = [node for node in candidates if node.get("clickable") == "true"
               or node.get("class") == "android.widget.Button"]
    pattern = re.compile(INSTALL, re.I)
    action = match_node(buttons, pattern)
    if action is not None:
        return action
    nested = {node for parent in buttons for node in parent.iter("node")}
    return match_node([node for node in candidates if node in nested], pattern)


def web_packages(shell):
    # No account, external application or imported profile on this AVD.
    # A web app minted during this test may have its own Android process.
    raw = shell("pm", "list", "packages", WEBAPK)
    return {match[1] for line in raw.splitlines()
            if (match := re.fullmatch(r"package:(org\.chromium\.webapk\.[\w.]+)", line.strip()))}


def disconnect(shell, before):
    installed = web_packages(shell) - before
    if len(installed) > 1:
        raise RuntimeError("Cannot identify a unique new WebAPK")
    shell("cmd", "connectivity", "airplane-mode", "enable")
    shell("svc", "wifi", "disable")
    if shell("settings", "get", "global", "airplane_mode_on") != "1":
        raise RuntimeError("Expected airplane mode before reopening Chrome")
    for package in [*installed, CHROME]:
        shell("am", "force-stop", package)
    print("Disconnected the test device. New WebAPK count:", len(installed), flush=True)


def installation_state(nodes):
    # Only emit known dialog states. Never dump a WebView, notifications
    # or generic system text into the public job log.
    labels = {"install", "install app", "installing", "installing…", "cancel", "add", "add shortcut",
              "create shortcut", "add to home screen", "add automatically", "school manager", "school",
              "try again", "close", "view details", "got it", "more options", "ok", "dismiss"}
    visible = set()
    for node in browser_actions(nodes):
        for attr in ("text", "content-desc"):
            label = node.get(attr, "").strip().lower()
            if label in labels:
                group = "launcher" if node.get("package") in LAUNCHERS else "browser"
                visible.add(group + "/" + label + ("*" if node.get("clickable") == "true" else ""))
    return ", ".join(sorted(visible)) or "no known controls"


def school_icon(nodes):
    # A browser tab, title or suggested search doesn't establish installation.
    rows = (node for node in nodes if node.get("package") in LAUNCHERS and node.get("clickable") == "true")
    return match_node(rows, re.compile(r"^(School|School Manager)$"))


def find_on_launcher(shell, controls):
    """Check the current page, a neighboring page and the app drawer on an empty AVD."""
    size = re.search(r"(\d+)x(\d+)", shell("wm", "size"))
    if not size:
        raise RuntimeError("No visible display for Chrome installation")
    width, height = map(int, size.groups())

    def swipe(left, top, right, bottom):
        points = (left * width, top * height, right * width, bottom * height)
        shell("input", "swipe", *(str(int(px)) for px in points), "410")
        time.sleep(0.75)

    # Android can add a shortcut to a new page instead of the default
    # one. Use the launcher to open it. An explicit browser intent would
    # make a failed installation look as though it had worked.
    for location in ("home", "next page", "app drawer", "remaining apps"):
        if location in {"home", "app drawer"}:
            shell("input", "keyevent", "KEYCODE_HOME")
            time.sleep(0.8)
        if location == "next page":
            swipe(0.83, 0.52, 0.16, 0.52)
        elif location in {"app drawer", "remaining apps"}:
            swipe(0.5, 0.79, 0.5, 0.21)
        nodes = controls()
        print("Launcher check:", location, installation_state(nodes), flush=True)
        icon = school_icon(nodes)
        if icon is not None:
            print("Located School Manager on", location, flush=True)
            return icon
    return None


def startup_dialog(nodes):
    # Never interact with an ordinary page button named Wait. A slow
    # virtual first boot can show the system dialog over the launcher.
    system = [node for node in nodes if node.get("package") == "android"]
    if match_node(system, "Close app") is None:
        return None
    return match_node(system, "Wait")


class ChromeStalled(RuntimeError):
    """Chrome showed its system responsiveness dialog again after Wait."""


def open_for_install(shell, find):
    # Chrome can stall while Play services initialize on an empty phone.
    # Only restart before loading the landing page. Never retry a failed
    # installation, an offline launch or an ordinary missing control.
    for attempt in range(2):
        shell("am", "start", "-W", "-a", "android.intent.action.VIEW", "-d",
              f"http://127.0.0.1:{PORT}/", "-p", CHROME)
        try:
            find(r"^Open web app", seconds=120, welcome=True)
            return
        except ChromeStalled:
            if attempt:
                raise
            print("Restarting the stalled browser before installation", flush=True)
            shell("am", "force-stop", CHROME)
            time.sleep(5)


def check_window(adb, phase):
    # The forward connects only to the new emulator's local test socket.
    # It cannot provide web content when the reverse tunnel has been closed.
    port = adb("forward", "tcp:0", "localabstract:chrome_devtools_remote").decode().strip()
    if not re.fullmatch(r"[1-9][0-9]{3,4}", port) or int(port) > 65535:
        raise RuntimeError("No disposable Chrome test port")
    try:
        subprocess.run(["node", "scripts/ci/installed-android.js", port, phase],
                       cwd=APP, check=True, timeout=250)
    finally:
        adb("forward", "--remove", "tcp:" + port, required=False)


def exercise(adb, screen, coordinates):
    def shell(*args):
        return adb("shell", *args).decode(errors="replace").strip()

    require_phone(shell("getprop", "ro.kernel.qemu"), shell("pm", "path", CHROME), os.environ)
    # The site is loopback-only. Let a stock Play image reach its normal
    # installer service before the separate offline cold-launch check.
    before = web_packages(shell)
    print("Bundled browser", next((line.strip() for line in shell("dumpsys", "package", CHROME).splitlines()
                                    if "versionName=" in line), "version unavailable"), flush=True)

    def press(node):
        shell("input", "tap", *coordinates(node))
        time.sleep(0.7)

    waited_for = None

    def controls():
        nonlocal waited_for
        nodes = screen(adb)
        wait = startup_dialog(nodes)
        if wait is None:
            return nodes
        message = next((node.get("text") for node in nodes if node.get("package") == "android"
                        and "responding" in node.get("text", "").lower()), "no process name")
        print("Android responsiveness dialog:", message[:90], flush=True)
        if waited_for is not None:
            if waited_for == message and re.fullmatch(r"Chrome (?:isn['’]t|is not) responding\.?", message):
                waited_for = None
                raise ChromeStalled(message)
            raise RuntimeError("The Android browser environment did not recover")
        waited_for = message
        press(wait)
        # Give the first process time to return before polling its UI again.
        time.sleep(5)
        return []

    def find(pattern, seconds=38, welcome=False, native=False):
        deadline = time.monotonic() + seconds
        labels = []
        while time.monotonic() < deadline:
            nodes = controls()
            if native and pattern == INSTALL:
                item = installation_action(nodes)
            else:
                item = match_node(browser_actions(nodes) if native else nodes, re.compile(pattern, re.I))
            if item is not None:
                return item
            if nodes:
                labels = [str(n.get("text") or n.get("content-desc"))[:38] for n in nodes
                          if n.get("clickable") == "true" and (n.get("text") or n.get("content-desc"))]
            if welcome:
                # Never sign in or enable browser synchronization.
                decline = match_node(browser_actions(nodes),
                                     re.compile(r"^(Use without an account|No thanks|Not now|Skip|Got it)$", re.I))
                if decline is not None:
                    press(decline)
                    continue
            time.sleep(0.45)
        raise RuntimeError(f"No {pattern} on the disposable phone. Visible controls {labels[:16]}")

    def launch(phase):
        for _ in range(3):
            icon = find_on_launcher(shell, controls)
            if icon is not None:
                press(icon)
                try:
                    check_window(adb, phase)
                except (RuntimeError, subprocess.SubprocessError):
                    image = adb("exec-out", "screencap", "-p", required=False)
                    if image.startswith(b"\x89PNG\r\n\x1a\n"):
                        (Path(os.environ["RUNNER_TEMP"]) / "android-pwa.png").write_bytes(image)
                    raise
                return
        raise RuntimeError("No School Manager entry on either Home Screen page or in the app drawer")

    # Wait for the user-facing launcher. sys.boot_completed alone can
    # happen well before a fresh Play image can open a browser window.
    deadline = time.monotonic() + 120
    while not any(node.get("package") in LAUNCHERS for node in controls()):
        if time.monotonic() >= deadline:
            raise RuntimeError("The emulator did not reach its Home Screen")
        time.sleep(1)
    tunnel = "tcp:" + str(PORT)
    adb("reverse", tunnel, tunnel)
    try:
        with serve():
            open_for_install(shell, find)
            print("Loaded School Manager on the emulator", flush=True)
            press(find(MENU, native=True))
            press(find(r"^(Add to Home screen|Install app|Install and create shortcut)$", native=True))
            confirm = find(INSTALL, native=True)
            print("Chrome prompt:", confirm.get("text") or confirm.get("content-desc"), flush=True)
            press(confirm)
            # Chrome versions differ in whether the launcher needs a second
            # confirmation. Only click installer actions on this empty AVD.
            # Do not dismiss a pending Android pin dialog by going
            # home immediately after Chrome's asynchronous request.
            deadline = time.monotonic() + 105
            last_state = None
            while time.monotonic() < deadline:
                nodes = controls()
                state = installation_state(nodes)
                if state != last_state:
                    print("Installation state:", state, flush=True)
                    last_state = state
                if school_icon(nodes) is not None:
                    break
                action = installation_action(nodes)
                if action is not None:
                    print("Installation prompt:", action.get("package"), action.get("text"), flush=True)
                    press(action)
                    if action.get("package") in LAUNCHERS:
                        break
                elif web_packages(shell) - before:
                    print("Chrome installed a new WebAPK", flush=True)
                    break
                time.sleep(0.8)
            launch("online")
            disconnect(shell, before)
    finally:
        adb("reverse", "--remove", tunnel)
    launch("offline")
