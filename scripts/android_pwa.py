#!/usr/bin/env python3
"""Check Chrome's launcher flow on a disposable phone, with no external network."""
# SPDX-License-Identifier: AGPL-3.0-only
import os
import re
import time

from android_guest import match_node
from installation_preview import PORT, serve

CHROME = "com.android.chrome"
IMAGE = "system-images;android-35;google_apis_playstore;x86_64"
LAUNCHERS = {"com.google.android.apps.nexuslauncher", "com.android.launcher3"}


def require_phone(emulator, app, env):
    if (emulator != "1" or not app.startswith("package:") or env.get("PREVIEW_IMAGE") != IMAGE
            or env.get("EXPO_PUBLIC_API_URL") != "https://school.invalid"):
        raise RuntimeError("The Chrome check requires an isolated Play emulator with a bundled browser")


MENU = r"^(More options|Customize and control Google Chrome)$"
INSTALL = r"^(Install|Install app|Add|Add automatically|Create shortcut|Add to Home screen)$"


def browser_actions(nodes):
    # The landing page also has an Install link. A tap inside the page
    # cannot count as confirmation in a browser or launcher dialog.
    content = {child for node in nodes if node.get("class") == "android.webkit.WebView"
               for child in node.iter("node")}
    return [node for node in nodes if node not in content and node.get("package") in LAUNCHERS | {CHROME, "android"}]


def school_icon(nodes):
    # A browser tab, title or suggested search doesn't establish installation.
    rows = (node for node in nodes if node.get("package") in LAUNCHERS and node.get("clickable") == "true")
    return match_node(rows, re.compile(r"^(School|School Manager)$"))


def startup_dialog(nodes):
    # Never interact with an ordinary page button named Wait. A slow
    # virtual first boot can show the system dialog over the launcher.
    system = [node for node in nodes if node.get("package") == "android"]
    if match_node(system, "Close app") is None:
        return None
    return match_node(system, "Wait")


def exercise(adb, screen, coordinates):
    def shell(*args):
        return adb("shell", *args).decode(errors="replace").strip()

    require_phone(shell("getprop", "ro.kernel.qemu"), shell("pm", "path", CHROME), os.environ)
    shell("cmd", "connectivity", "airplane-mode", "enable")
    shell("svc", "wifi", "disable")
    if shell("settings", "get", "global", "airplane_mode_on") != "1":
        raise RuntimeError("Expected airplane mode before opening Chrome")
    print("Bundled browser", next((line.strip() for line in shell("dumpsys", "package", CHROME).splitlines()
                                    if "versionName=" in line), "version unavailable"), flush=True)

    def press(node):
        shell("input", "tap", *coordinates(node))
        time.sleep(0.7)

    waited = False

    def controls():
        nonlocal waited
        nodes = screen(adb)
        wait = startup_dialog(nodes)
        if wait is None:
            return nodes
        message = next((node.get("text") for node in nodes if node.get("package") == "android"
                        and "responding" in node.get("text", "").lower()), "no process name")
        print("Android responsiveness dialog:", message[:90], flush=True)
        if waited:
            raise RuntimeError("The Android browser environment did not recover")
        waited = True
        press(wait)
        return []

    def find(pattern, seconds=38, welcome=False, launcher=False, native=False):
        deadline = time.monotonic() + seconds
        labels = []
        while time.monotonic() < deadline:
            nodes = controls()
            if launcher:
                item = school_icon(nodes)
            else:
                item = match_node(browser_actions(nodes) if native else nodes, re.compile(pattern, re.I))
            if item is not None:
                return item
            if nodes:
                labels = [str(n.get("text") or n.get("content-desc"))[:38] for n in nodes
                          if n.get("clickable") == "true" and (n.get("text") or n.get("content-desc"))]
            if welcome:
                # Never sign in or enable browser synchronization.
                decline = match_node(nodes, re.compile(r"^(Use without an account|No thanks|Not now|Skip|Got it)$", re.I))
                if decline is not None:
                    press(decline)
                    continue
            time.sleep(0.45)
        raise RuntimeError(f"No {pattern} on the disposable phone. Visible controls {labels[:16]}")

    def launch():
        shell("input", "keyevent", "KEYCODE_HOME")
        press(find("School icon", launcher=True))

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
            shell("am", "start", "-W", "-a", "android.intent.action.VIEW", "-d",
                  f"http://127.0.0.1:{PORT}/", "-p", CHROME)
            find(r"^Open web app", seconds=120, welcome=True)
            print("Loaded School Manager on the emulator", flush=True)
            press(find(MENU, native=True))
            press(find(r"^(Add to Home screen|Install app|Install and create shortcut)$", native=True))
            press(find(INSTALL, native=True))
            print("Confirmed the installation action in Chrome", flush=True)
            # Chrome versions differ in whether the launcher needs a second
            # confirmation. Only click installer actions on this empty AVD.
            for _ in range(3):
                nodes = controls()
                action = match_node(browser_actions(nodes), re.compile(INSTALL, re.I))
                if action is None:
                    break
                press(action)
            launch()
            press(find(r"^Open web app", seconds=60))
            press(find(r"^Skip$"))
            find(r"^Add subject$")
            print("Launched from the Home Screen and skipped the guest tour", flush=True)
            shell("am", "force-stop", CHROME)
    finally:
        adb("reverse", "--remove", tunnel)
    launch()
    find(r"^Add subject$", seconds=60)
    nodes = controls()
    if not nodes:
        raise RuntimeError("No accessible window on the offline restart")
    toolbar = any(n.get("resource-id") in {CHROME + ":id/url_bar", CHROME + ":id/toolbar"} for n in nodes)
    print("Cold launch with no server or port forwarding:", "browser shortcut" if toolbar else "app window", flush=True)
    if toolbar:
        raise RuntimeError("The browser created only a tab shortcut on this device")
