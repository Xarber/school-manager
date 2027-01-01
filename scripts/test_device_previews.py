#!/usr/bin/env python3
"""Regression checks for the disposable simulator and emulator controller."""
# SPDX-License-Identifier: AGPL-3.0-only
from pathlib import Path
from contextlib import contextmanager
import hashlib
import json
import plistlib
import subprocess
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock, patch
from xml.etree import ElementTree

from simulator_ui import exercise as simulator_test, host_architecture, test_passed as guest_passed
from standalone_launch import android_home, android_overview, retained_package, school_snapshot
from installation_preview import has_manifest, serve
from safari_pwa import check as safari
from ios_guest import check as guest, guest_plan
from android_guest import (check_agenda, check_sample_posts, check_text_size, elapsed_ms, frame_summary, lesson_heights, match_node, memory_mib,
                           open_deleted_subject, performance_sample, require_disposable, reveal_control, text_samples)
from android_pwa import (CHROME, IMAGE, MENU, ChromeStalled, browser_actions, check_window, disconnect,
                         find_on_launcher, installation_action, installation_state, open_for_install,
                         require_phone, school_icon, startup_dialog, web_packages)
from device_previews import (APP, PACKAGE, apple, apple_frame, await_manifest, chat_send, check_media, choose_simulator, coordinates,
                             app_container, create_emulator, failed_preview, installed_app, launch_preview, screen,
                             post_editor, private_answer, rectangle, school_heights, school_images, validate_runner, wake_emulator)


class PreviewTests(unittest.TestCase):
    @contextmanager
    def simulated_time(self, interval):
        elapsed = 0

        def advance(_):
            nonlocal elapsed
            elapsed += interval

        with patch("device_previews.time.monotonic", lambda: elapsed), patch("device_previews.time.sleep", advance):
            yield lambda: elapsed

    def test_acceleration_setup_refuses_local_and_self_hosted_machines(self):
        helper = APP.parent / "scripts" / "check-android-acceleration.sh"
        subprocess.run(["bash", "-n", helper], check=True)
        for runner, system in (("self-hosted", "Linux"), ("github-hosted", "macOS")):
            with self.subTest(runner=runner, system=system):
                env = {"RUNNER_ENVIRONMENT": runner, "RUNNER_OS": system, "GITHUB_ACTIONS": "true"}
                result = subprocess.run(["bash", helper], env=env, capture_output=True)
                self.assertEqual(result.returncode, 1)
                self.assertIn(b"disposable GitHub Linux runners", result.stderr)

    def test_simulator_checks_put_the_binary_before_the_architecture_list(self):
        # Xcode 26.6 on Intel treats every argument after -verify_arch as a CPU.
        workflows = APP.parent / ".github" / "workflows"
        for name, cpu in (("device-previews", "$(uname -m)"), ("testing-packages", "$arch")):
            with self.subTest(workflow=name):
                lines = (workflows / (name + ".yml")).read_text().splitlines()
                checks = [line.strip() for line in lines if "lipo " in line and "-verify_arch" in line]
                self.assertEqual(checks, [f'xcrun lipo "$app/SchoolManager" -verify_arch "{cpu}"'])

    def test_simulator_binaries_follow_the_host_architecture(self):
        for arch in ("arm64", "x86_64"):
            with patch("simulator_ui.platform.machine", return_value=arch):
                self.assertEqual(host_architecture(), f"ARCHS={arch}")
        with patch("simulator_ui.platform.machine", return_value="unknown"):
            with self.assertRaises(RuntimeError):
                host_architecture()

    def test_slow_capture_waits_for_the_receipt_after_the_final_image(self):
        directory = Mock()
        directory.glob.side_effect = lambda _: range(min(28, elapsed() // 6))

        def read(name):
            if name == "media-step.txt" and elapsed() >= 260:
                return b"playing video"
            if name == "screenshots.json":
                return b'{"media":{}}' if elapsed() >= 390 else b'{"media":'
            return b""

        with self.simulated_time(10) as elapsed:
            self.assertEqual(await_manifest("ipad", read, directory), {"media": {}})
            self.assertEqual(elapsed(), 390)

    def test_stalled_or_repeating_progress_never_replaces_a_manifest(self):
        for advancing, deadline in ((False, 180), (True, 480)):
            with self.subTest(advancing=advancing):
                directory = Mock()
                directory.glob.side_effect = lambda _: range(elapsed() // 30 if advancing else 28)

                def read(name):
                    if name != "media-step.txt":
                        return b""
                    return b"playing video" if elapsed() % 60 == 0 else b"playing voice"

                with self.simulated_time(30) as elapsed:
                    with self.assertRaisesRegex(RuntimeError, "No completed screenshot manifest"):
                        await_manifest("ipad", read, directory)
                    self.assertEqual(elapsed(), deadline)

        with self.assertRaisesRegex(RuntimeError, "Preview failed: sample"):
            await_manifest("androidPhone", lambda _: b"sample")

    def test_idle_simulator_probe_does_not_count_as_progress(self):
        directory = Mock()
        directory.glob.return_value = range(28)
        for resumes in (True, False):
            probe = Mock(return_value=b"frame", side_effect=None if resumes else subprocess.TimeoutExpired("io", 30))

            def read(name):
                if name == "media-step.txt":
                    return b"converting photo"
                if resumes and name == "screenshots.json" and probe.called:
                    return b'{"media":{}}'
                return b""

            with self.simulated_time(10) as elapsed:
                if resumes:
                    self.assertEqual(await_manifest("iphone", read, directory, probe), {"media": {}})
                else:
                    with self.assertRaisesRegex(RuntimeError, "No completed screenshot manifest"):
                        await_manifest("iphone", read, directory, probe)
                    self.assertEqual(elapsed(), 180)
                probe.assert_called_once_with()

    def test_attachment_check_matches_the_last_capture_and_rejects_bad_receipts(self):
        with TemporaryDirectory() as output:
            path = Path(output) / "tour.png"
            path.write_bytes(b"sample")
            receipt = {"source": path.name, "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
                       "jpegBytes": 30, "audioMs": 134, "videoMs": 109}
            report = {"captures": [{"file": path.name}], "media": receipt}
            check_media(report, path.parent)
            for change in ({"source": "../outside"}, {"sha256": "0" * 64}, {"jpegBytes": 0}, {"jpegBytes": True},
                           {"audioMs": False}, {"videoMs": None}, {"audioMs": 99}, {"videoMs": 1201}):
                with self.assertRaisesRegex(ValueError, "media round trip"):
                    check_media({**report, "media": {**receipt, **change}}, path.parent)

    @patch("android_pwa.time.sleep")
    def test_only_a_stalled_browser_can_restart_before_installation(self, sleep):
        shell = Mock()
        find = Mock(side_effect=[ChromeStalled(), object()])
        open_for_install(shell, find)
        first, stop, second = shell.call_args_list
        self.assertEqual(first, second)
        self.assertEqual(stop.args, ("am", "force-stop", CHROME))
        self.assertEqual(find.call_count, 2)
        find.assert_called_with("^Open web app", seconds=120, welcome=True)
        sleep.assert_called_once()

        shell.reset_mock()
        with self.assertRaisesRegex(RuntimeError, "Missing control"):
            open_for_install(shell, Mock(side_effect=RuntimeError("Missing control")))
        self.assertEqual(shell.call_count, 1)

    @patch("android_pwa.time.sleep")
    def test_a_persistently_unresponsive_browser_fails_the_job(self, sleep):
        find = Mock(side_effect=ChromeStalled())
        with self.assertRaises(ChromeStalled):
            open_for_install(Mock(), find)
        self.assertEqual(find.call_count, 2)
        sleep.assert_called_once()

    @patch("android_pwa.subprocess.run")
    def test_installed_window_uses_one_temporary_port_even_on_failure(self, process):
        adb = Mock(return_value=b"44123\n")
        process.side_effect = subprocess.CalledProcessError(1, ["node"])
        with self.assertRaises(subprocess.CalledProcessError):
            check_window(adb, "offline")
        adb.assert_any_call("forward", "tcp:0", "localabstract:chrome_devtools_remote")
        self.assertEqual(process.call_args.args[0], ["node", "scripts/ci/installed-android.js", "44123", "offline"])
        adb.assert_called_with("forward", "--remove", "tcp:44123", required=False)
        for port in (b"", b"99999", b"4321/other"):
            with self.assertRaises(RuntimeError):
                check_window(Mock(return_value=port), "online")
        self.assertEqual(process.call_count, 1)

    def test_only_a_system_responsiveness_dialog_can_receive_wait(self):
        wait = ElementTree.Element("node", text="Wait", package="android")
        close = ElementTree.Element("node", text="Close app", package="android")
        self.assertIsNone(startup_dialog([wait]))
        self.assertIs(startup_dialog([wait, close]), wait)
        wait.set("package", "com.android.chrome")
        self.assertIsNone(startup_dialog([wait, close]))

    def test_browser_installation_uses_native_controls_only(self):
        page = ElementTree.Element("node", {"class": "android.webkit.WebView", "package": CHROME})
        link = ElementTree.SubElement(page, "node", text="Install", package=CHROME)
        prompt = ElementTree.Element("node", text="Install", package=CHROME)
        other = ElementTree.Element("node", text="Add", package="other")
        self.assertEqual(browser_actions([page, link, other, prompt]), [prompt])
        self.assertRegex("Customize and control Google Chrome", MENU)
        self.assertRegex("More options", MENU)
        self.assertNotRegex("More options for School", MENU)

    def test_installation_selects_buttons_not_headings_or_page_content(self):
        title = ElementTree.Element("node", text="Install app", package=CHROME)
        web = ElementTree.Element("node", {"class": "android.webkit.WebView", "package": CHROME})
        action = ElementTree.SubElement(web, "node", text="Install", clickable="true", package=CHROME)
        dialog = ElementTree.Element("node", text="Install", clickable="true", package=CHROME)
        prompt = ElementTree.Element("node", clickable="true", package="com.android.launcher3")
        option = ElementTree.SubElement(prompt, "node", text="Add automatically", package="com.android.launcher3")
        unknown = ElementTree.Element("node", text="private data", package="android")
        self.assertIsNone(installation_action([title, web, action]))
        self.assertIs(installation_action([title, web, action, dialog]), dialog)
        self.assertIs(installation_action([prompt, option, unknown]), option)
        self.assertEqual(installation_state([web, action, dialog, unknown]), "browser/install*")

    def test_cold_launch_disconnects_and_closes_only_the_new_web_package(self):
        existing = "package:org.chromium.webapk.old"
        other = "package:com.example.unrelated"
        added = "package:org.chromium.webapk.a1"
        listing = [existing, other, "package:org.chromium.webapk.invalid value"]
        shell = Mock(return_value="\n".join(listing))
        before = web_packages(shell)
        self.assertEqual(before, {"org.chromium.webapk.old"})
        for installed in (False, True):
            shell.reset_mock()
            shell.side_effect = ["\n".join([*listing, added] if installed else listing), "", "", "1", "", ""]
            disconnect(shell, before)
            stops = [item.args[-1] for item in shell.call_args_list if item.args[:2] == ("am", "force-stop")]
            self.assertEqual(stops, ["org.chromium.webapk.a1", CHROME] if installed else [CHROME])
        shell.side_effect = ["\n".join([added, added + "2"])]
        with self.assertRaisesRegex(RuntimeError, "unique"):
            disconnect(shell, before)
        shell.side_effect = ["", "", "", "0"]
        with self.assertRaisesRegex(RuntimeError, "airplane mode"):
            disconnect(shell, before)

    def test_mobile_browser_needs_a_disposable_profile_and_a_real_launcher_icon(self):
        env = {"PREVIEW_IMAGE": IMAGE, "EXPO_PUBLIC_API_URL": "https://school.invalid"}
        require_phone("1", "package:/system/Chrome", env)
        for args in (("0", "package:no", env), ("1", "", env), ("1", "package:no", {})):
            with self.assertRaises(RuntimeError):
                require_phone(*args)
        attributes = {"clickable": "true", "text": "School", "package": "com.android.launcher3"}
        icon = ElementTree.Element("node", attributes)
        self.assertIs(school_icon([icon]), icon)
        for change in ({"package": "com.android.chrome"}, {"text": "School day"}, {"clickable": "false"}):
            self.assertIsNone(school_icon([ElementTree.Element("node", {**attributes, **change})]))

    @patch("android_pwa.time.sleep")
    def test_installed_icons_can_land_on_a_second_page_or_in_the_drawer(self, _sleep):
        shell = Mock(return_value="Physical size: 1080x2340")
        chrome = ElementTree.Element("node", text="School", clickable="true", package=CHROME)
        icon = ElementTree.Element("node", text="School", clickable="true", package="com.android.launcher3")
        for position in range(4):
            shell.reset_mock()
            controls = Mock(side_effect=[[chrome]] * position + [[icon]])
            self.assertIs(find_on_launcher(shell, controls), icon)
            self.assertEqual(controls.call_count, position + 1)
            swipes = [call.args for call in shell.call_args_list if call.args[:2] == ("input", "swipe")]
            self.assertEqual(len(swipes), position)
            if position:
                self.assertEqual(swipes[0][3], swipes[0][5])
            if position > 1:
                self.assertEqual(swipes[-1][2], swipes[-1][4])
        self.assertIsNone(find_on_launcher(shell, lambda: [chrome]))
        shell.return_value = ""
        with self.assertRaises(RuntimeError):
            find_on_launcher(shell, lambda: [icon])

    def test_emulator_waits_for_a_responsive_window_manager(self):
        # The first command reaches a booted device before the window
        # manager can respond. The next size request also times out.
        adb = Mock(side_effect=[
            b"", RuntimeError("wm failed"),
            b"", b"", subprocess.TimeoutExpired("wm", 10),
            b"", b"", b"Physical size: 0x0",
            b"", b"", b"Physical size: 1080x2400",
        ])
        with patch("device_previews.time.sleep") as pause:
            self.assertEqual(wake_emulator(adb), "Physical size: 1080x2400")
            self.assertEqual(pause.call_count, 3)

    def test_frame_intervals_count_only_complete_ordered_samples(self):
        frames = """Flags,IntendedVsync,HandleInputStart,SyncQueued,SyncStart,SwapBuffers,FrameCompleted
0,1000000,2000000,5000000,6000000,7000000,9000000
0,1000000,3000000,5000000,,12000000,10000000
0,1000000,0,5000000,4000000,6000000,9000000
1,1000000,7000000,8000000,9000000,10000000,15000000"""
        result = frame_summary(frames)
        self.assertEqual(result["frames"], 3)
        self.assertEqual(result["intendedToInput"], {"samples": 2, "medianMs": 1.5})
        self.assertEqual(result["inputToSyncQueue"], {"samples": 2, "medianMs": 2.5})
        self.assertEqual(result["syncWait"], {"samples": 1, "medianMs": 1})
        self.assertEqual(result["swapToCompletion"], {"samples": 2, "medianMs": 2.5})
        self.assertEqual(result["intendedToSwap"], {"samples": 2, "medianMs": 5.5})
        self.assertNotIn("deadlines", result)

    def test_deadlines_use_the_device_timestamp_for_each_completed_frame(self):
        frames = """Flags,IntendedVsync,FrameDeadline,FrameCompleted,
0,1000000,17000000,17000000,
0,1000000,18000000,19000000,
0,1000000,34000000,20000000,
1,1000000,17000000,19000000,
0,1000000,18000000,9223372036854775807,
0,1000000,0,18000000,
0,1000000,1000000,18000000,
0,1000000,9223372036854775807,18000000,
0,1000000,,18000000,
Flags,IntendedVsync,FrameCompleted,
0,1000000,32000000,"""
        result = frame_summary(frames)
        # Older Android windows may only have the duration columns.
        self.assertEqual(result["frames"], 8)
        self.assertEqual(result["deadlines"], {"samples": 3, "late": 1})
        self.assertNotIn("intendedToSwap", result)

    def test_android_profile_is_visible_to_the_same_emulator(self):
        def sdk(command, env, **kwargs):
            folder = Path(env["ANDROID_AVD_HOME"])
            self.assertEqual(folder.parent, Path(env["ANDROID_USER_HOME"]))
            self.assertEqual(folder.parent, Path(env["ANDROID_EMULATOR_HOME"]))
            self.assertEqual(folder.parent.parent, Path(env["ANDROID_SDK_HOME"]))
            if command[-1] == "-list-avds":
                return subprocess.CompletedProcess(command, 0, stdout=b"SchoolandroidPhone\n")
            directory = command[command.index("-p") + 1]
            self.assertEqual(folder, directory.parent)
            directory.mkdir()
            (directory / "config.ini").touch()

        with TemporaryDirectory() as output, patch("device_previews.subprocess.run", sdk):
            name, _ = create_emulator(Path("sdk"), "androidPhone", "image", Path(output))
            self.assertEqual(name, "SchoolandroidPhone")
            with self.assertRaisesRegex(RuntimeError, "did not find SchoolandroidTablet"):
                create_emulator(Path("sdk"), "androidTablet", "image", Path(output))

    def test_device_access_needs_the_hosted_manual_workflow(self):
        env = {
            "GITHUB_ACTIONS": "true", "RUNNER_ENVIRONMENT": "github-hosted",
            "GITHUB_EVENT_NAME": "workflow_dispatch", "GITHUB_REF": "refs/heads/testing",
            "GITHUB_REPOSITORY": "Xarber/school-manager", "APP_CHANNEL": "development", "APP_VARIANT": "development",
        }
        for kind in ("iphone", "ipad", "androidPhone", "androidTablet"):
            validate_runner(env, kind)
        for key in env:
            with self.assertRaises(RuntimeError):
                validate_runner({**env, key: ""}, "iphone")
        with self.assertRaises(RuntimeError):
            validate_runner(env, "other")

    def test_only_the_two_retained_runnable_packages_can_launch(self):
        revision = "a" * 40
        version = json.loads((APP / "package.json").read_text())["version"]
        env = {
            "GITHUB_ACTIONS": "true", "RUNNER_ENVIRONMENT": "github-hosted",
            "GITHUB_EVENT_NAME": "workflow_dispatch", "GITHUB_REF": "refs/heads/testing",
            "GITHUB_REPOSITORY": "Xarber/school-manager", "APP_CHANNEL": "development", "APP_VARIANT": "development",
            "GITHUB_SHA": revision, "BUILD_COMMIT": revision, "BUILD_NUMBER": "200",
            "EXPO_PUBLIC_API_URL": json.loads((APP / "constants/xcenter.json").read_text())["api"],
        }
        for kind, device, suffix in [("apk", "androidPhone", "android-test-key.apk"),
                                     ("simulator", "iphone", "ios-simulator.app.zip")]:
            with self.subTest(kind=kind), TemporaryDirectory() as output:
                root = Path(output)
                package = root / f"SchoolManager-{version}-testing-200-{revision[:12]}-{suffix}"
                package.write_bytes(b"fixture")
                digest = hashlib.sha256(package.read_bytes()).hexdigest()
                (root / "revision.txt").write_text(revision + "\n")
                (root / "SHA256SUMS").write_text(f"{digest}  {package.name}\n")
                settings = {**env, "FORMAT": kind}
                self.assertEqual(retained_package(root, settings), (device, package))
                for change in [{"FORMAT": "ipa"}, {"FORMAT": "aab"}, {"GITHUB_SHA": "0" * 40},
                               {"BUILD_COMMIT": "0" * 40}, {"EXPO_PUBLIC_API_URL": "https://school.invalid"},
                               {"GITHUB_REF": "refs/heads/master"}, {"BUILD_NUMBER": "201"}]:
                    with self.assertRaises(RuntimeError):
                        retained_package(root, {**settings, **change})
                package.write_bytes(b"replacement")
                with self.assertRaisesRegex(RuntimeError, "checksum"):
                    retained_package(root, settings)

    @patch("standalone_launch.subprocess.run")
    @patch("standalone_launch.screen")
    def test_android_15_labels_the_task_and_can_leave_the_snapshot_partly_offscreen(self, screen, inspect):
        def overview(left, right, label="School Manager"):
            panel = ElementTree.Element("node", package="com.android.launcher3", bounds="[0,0][1080,2400]",
                                        **{"resource-id": "com.android.launcher3:id/overview_panel"})
            task = ElementTree.SubElement(panel, "node", package="com.android.launcher3",
                                          **{"resource-id": "com.android.launcher3:id/task", "content-desc": label})
            snapshot = ElementTree.SubElement(task, "node", package="com.android.launcher3",
                                              bounds=f"[{left},316][{right},1947]",
                                              **{"resource-id": "com.android.launcher3:id/snapshot", "content-desc": ""})
            return [panel, task, snapshot]

        edge = overview(467, 1080)
        middle = overview(173, 907)
        other = overview(0, 100, "Calendar")
        self.assertIsNone(school_snapshot(other))
        self.assertIsNone(school_snapshot(edge + middle))
        self.assertIsNone(school_snapshot(edge[:2] + other[2:]))
        self.assertEqual(school_snapshot(overview(0, 680))[1], "left")
        self.assertEqual(school_snapshot(edge)[1], "right")
        screen.side_effect = [other + edge, middle, other, middle]
        adb = Mock(side_effect=lambda *args, **kw: b"frame" if "screencap" in args else b"1")
        returned = Mock()
        android_overview(adb, returned)
        self.assertEqual(returned.call_count, 2)
        self.assertEqual([call.args[0][-4:] for call in inspect.call_args_list], [
            ["467", "316", "1080", "1947"],
            ["173", "316", "907", "1947"],
            ["173", "316", "907", "1947"],
        ])
        self.assertEqual(sum(call.args[2] == "swipe" for call in adb.call_args_list
                             if call.args[:2] == ("shell", "input")), 1)

    @patch("standalone_launch.subprocess.run")
    @patch("standalone_launch.screen")
    def test_recents_checks_only_the_school_card_and_returns_after_both_paths(self, screen, inspect):
        def card(label, bounds):
            return ElementTree.Element("node", package="com.android.launcher3", bounds=bounds,
                                       **{"resource-id": "com.android.launcher3:id/snapshot", "content-desc": label})

        apps = [card("Calendar", "[0,0][100,800]"), card("School Manager", "[130,50][630,850]")]
        screen.side_effect = [apps, [ElementTree.Element("node", package="com.android.launcher3")], apps]
        adb = Mock(side_effect=lambda *args, **kw: b"frame" if "screencap" in args else b"1")
        returned = Mock()
        android_overview(adb, returned)
        self.assertEqual(returned.call_count, 2)
        self.assertEqual(inspect.call_count, 2)
        for call in inspect.call_args_list:
            self.assertEqual(call.args[0][-4:], ["130", "50", "630", "850"])
            self.assertEqual(call.kwargs["input"], b"frame")
            self.assertTrue(call.kwargs["check"])
        actions = [c.args[2:] for c in adb.call_args_list if c.args[:2] == ("shell", "input")]
        self.assertEqual(actions, [("keyevent", "KEYCODE_APP_SWITCH"), ("tap", "380", "450"),
                                   ("keyevent", "KEYCODE_HOME"), ("keyevent", "KEYCODE_APP_SWITCH"),
                                   ("tap", "380", "450")])
        for results in ([b"0"], [b"1", b"0"]):
            with self.assertRaisesRegex(RuntimeError, "offline emulator"):
                android_overview(Mock(side_effect=results), returned)

    @patch("standalone_launch.android_overview")
    @patch("standalone_launch.screen")
    def test_standalone_apk_requires_a_disconnected_emulator_and_a_persistent_tour(self, screen, overview):
        def display(*labels):
            return [ElementTree.Element("node", text=text, bounds="[0,0][100,80]", package=PACKAGE) for text in labels]

        one = display("Step 1 of 3", "Daily agenda", "Continue")
        two = display("Step 2 of 3", "Calendar", "Continue", "Back")
        last = display("Step 3 of 3", "Scheduled exams", "Done")
        home = display("Add subject", "Try a sample class")
        fresh = display("Homework done · 0 of 2", "Close sample", "Exercises 8 to 12, 11:30")
        changed = display("Homework done · 1 of 2", "Close sample")
        screen.side_effect = [one, two, one, two, last, home, home, home, fresh, changed, home, fresh, home]
        adb = Mock(side_effect=lambda *args: b"Status: ok\nTotalTime: 123" if "start" in args else b"1")
        android_home(adb)
        overview.assert_called_once()
        calls = [call.args for call in adb.call_args_list]
        self.assertEqual(calls.count(("shell", "settings", "get", "global", "airplane_mode_on")), 2)
        self.assertEqual(calls.count(("shell", "am", "force-stop", PACKAGE)), 1)
        self.assertEqual(calls.count(("shell", "input", "tap", "50", "40")), 10)
        samples = [i for i, args in enumerate(calls) if args == ("shell", "dumpsys", "gfxinfo", PACKAGE, "framestats")]
        self.assertEqual(len(samples), 2)
        stop = calls.index(("shell", "am", "force-stop", PACKAGE))
        self.assertLess(samples[0], stop)
        self.assertGreater(samples[1], stop)
        with self.assertRaisesRegex(RuntimeError, "emulator"):
            android_home(Mock(return_value=b"0"))
        with self.assertRaisesRegex(RuntimeError, "airplane"):
            android_home(Mock(side_effect=[b"1", b"", b"", b"0"]))
        screen.side_effect = [display("Live sample preview")]
        with self.assertRaisesRegex(RuntimeError, "embedded"):
            android_home(adb)
        screen.side_effect = [one, two, one, two, last, home, display("Add subject", "Skip")]
        with self.assertRaisesRegex(RuntimeError, "returned"):
            android_home(adb)

    def test_performance_sample_uses_only_the_test_package_and_keeps_missing_data_unknown(self):
        shell = Mock(side_effect=["TOTAL PSS: 1536", "Flags,IntendedVsync,FrameCompleted\n0,100,10000100", ""])
        result = performance_sample(shell, PACKAGE, "First display", "Status: ok\nTotalTime: 125")
        self.assertEqual(result, {"screen": "First display", "pssMiB": 1.5, "initialDisplayMs": 125,
                                  "frameTimes": {"frames": 1, "medianMs": 10, "p95Ms": 10}})
        self.assertEqual([call.args for call in shell.call_args_list], [
            ("dumpsys", "meminfo", "-s", PACKAGE),
            ("dumpsys", "gfxinfo", PACKAGE, "framestats"),
            ("dumpsys", "gfxinfo", PACKAGE, "reset"),
        ])
        self.assertEqual(performance_sample(Mock(return_value=""), PACKAGE, "Home"),
                         {"screen": "Home", "pssMiB": None, "frameTimes": None})

    def test_school_controls_have_two_private_native_frames_outside_the_tour(self):
        image = b"\x89PNG\r\n\x1a\n" + b"S" * 2048
        with TemporaryDirectory() as output, patch.dict("os.environ", {"RUNNER_TEMP": output}), \
                patch("device_previews.validate_runner") as guard:
            with self.assertRaisesRegex(RuntimeError, "Missing or invalid"):
                school_images("iphone", lambda name: b"error")
            read = Mock(return_value=image)
            school_images("iphone", read)
            self.assertEqual(guard.call_args.args[1], "iphone")
            names = ["schools-light.png", "schools-dark.png", "schools-feed.png",
                     "schools-class-posts.png", "schools-notices.png"]
            self.assertEqual([call.args[0] for call in read.call_args_list], names)
            self.assertEqual(sorted(path.name for path in Path(output).iterdir()),
                             sorted("iphone-" + name for name in names))
            with self.assertRaises(FileExistsError):
                school_images("iphone", read)

    def test_preview_diagnostics_require_isolation_and_never_replace_a_capture(self):
        image = b"\x89PNG\r\n\x1a\n" + b"preview"
        capture = Mock(return_value=image)
        with patch.dict("os.environ", {}, clear=True):
            failed_preview("iphone", capture)
            capture.assert_not_called()
        with TemporaryDirectory() as folder, patch.dict("os.environ", {"RUNNER_TEMP": folder}), \
                patch("device_previews.validate_runner"):
            target = Path(folder) / "iphone-preview.png"
            failed_preview("iphone", lambda: b"error")
            self.assertFalse(target.exists())
            failed_preview("iphone", capture)
            failed_preview("iphone", lambda: image + b"unexpected")
            self.assertEqual(target.read_bytes(), image)
            failed_preview("ipad", Mock(side_effect=subprocess.TimeoutExpired("screenshot", 15)))
            self.assertEqual(list(Path(folder).iterdir()), [target])

    def test_simulator_frame_uses_the_named_file_and_cleans_up_partial_writes(self):
        image = b"\x89PNG\r\n\x1a\n" + b"preview"
        with TemporaryDirectory() as output, patch.dict("os.environ", {"RUNNER_TEMP": output}):
            def capture(*args, timeout):
                self.assertEqual(args[:3], ("io", "phone", "screenshot"))
                frame = Path(args[-1])
                self.assertEqual(frame.suffix, ".png")
                self.assertTrue(frame.is_relative_to(Path(output)))
                frame.write_bytes(image)
                return b"Simulator status, not image data"

            self.assertEqual(apple_frame(capture, "phone"), image)
            self.assertEqual(list(Path(output).iterdir()), [])
            with self.assertRaises(FileNotFoundError):
                apple_frame(Mock(return_value=image), "phone")
            self.assertEqual(list(Path(output).iterdir()), [])

    def test_bounded_simulator_lookup_retries_only_the_read(self):
        delay = subprocess.TimeoutExpired("get_app_container", 60)
        for kind in ("data", "app"):
            simctl = Mock(side_effect=[delay, b"/path/to/container\n"])
            self.assertEqual(app_container(simctl, "device", kind), Path("/path/to/container"))
            self.assertEqual(len(simctl.call_args_list), 2)
            for attempt in simctl.call_args_list:
                self.assertEqual(attempt.args, ("get_app_container", "device", PACKAGE, kind))
                self.assertLessEqual(attempt.kwargs["timeout"], 120)
        unavailable = Mock(side_effect=delay)
        with self.assertRaises(subprocess.TimeoutExpired):
            app_container(unavailable, "device", "app")
        self.assertEqual(unavailable.call_count, 2)
        for invalid in (b"", b"../not-an-install"):
            simctl = Mock(return_value=invalid)
            with self.assertRaises(RuntimeError):
                app_container(simctl, "device", "data")
            simctl.assert_called_once()

    def test_stalled_container_rechecks_the_same_install_before_launch(self):
        delay = subprocess.TimeoutExpired("get_app_container", 120)
        item = {"isAvailable": True, "name": "iPad", "udid": "tablet", "state": "Shutdown"}
        lookups = Mock(side_effect=[delay, delay, b"/installed.app"])
        actions = []

        def simulate(_, tool, action, *args, **kwargs):
            self.assertEqual(tool, "simctl")
            if action == "list":
                return json.dumps({"devices": {"test.iOS-26": [item]}}).encode()
            self.assertEqual(args[0], "tablet")
            actions.append(action)
            if action == "get_app_container":
                self.assertEqual(args[1:], (PACKAGE, "app"))
                return lookups()
            return b""

        bundle = Path("test.app")
        launch = Mock()
        with patch("device_previews.run", simulate), patch("device_previews.verify_installed_app") as verify:
            apple("ipad", bundle, launch_check=launch)
        verify.assert_called_once_with(Path("/installed.app"), bundle)
        launch.assert_called_once_with("tablet")
        launch.reset_mock()
        self.assertEqual(actions, [
            "bootstatus", "install", "get_app_container", "get_app_container",
            "shutdown", "bootstatus", "get_app_container", "shutdown",
        ])

        for state, boots in [("Booted", 1), ("Shutdown", 2)]:
            actions.clear()
            item["state"] = state
            lookups.side_effect = delay
            with patch("device_previews.run", simulate), self.assertRaises(subprocess.TimeoutExpired):
                apple("ipad", bundle, launch_check=launch)
            self.assertEqual(actions.count("bootstatus"), boots)
            self.assertEqual(actions.count("install"), 1)
            launch.assert_not_called()

    def test_stalled_documents_lookup_revalidates_the_app_before_any_capture(self):
        delay = subprocess.TimeoutExpired("get_app_container", 120)
        calls = Mock(side_effect=[b"", b"/first.app", delay, delay, b"", b"", b"/after.app"])
        with patch("device_previews.verify_installed_app", side_effect=[None, RuntimeError("Wrong app")]) as verify:
            with self.assertRaisesRegex(RuntimeError, "Wrong app"):
                installed_app(calls, "phone", Path("test.app"), documents=True, can_restart=True)
        self.assertEqual([call.args[0] for call in verify.call_args_list], [Path("/first.app"), Path("/after.app")])
        self.assertEqual([call.args[-1] for call in calls.call_args_list if call.args[0] == "get_app_container"],
                         ["app", "data", "data", "app"])

    def test_timed_out_install_requires_an_exact_simulator_bundle(self):
        with TemporaryDirectory() as output:
            bundle = Path(output)
            installed = bundle / "installed"
            installed.mkdir()
            (bundle / "main.jsbundle").write_bytes(b"preview")

            def simctl(action, *args, timeout):
                if action == "install":
                    self.assertGreater(timeout, 120)
                    raise subprocess.TimeoutExpired(action, timeout)
                self.assertEqual((action, *args), ("get_app_container", "device", "com.xarber.schoolmanager", "app"))
                return str(installed).encode()

            info = {"CFBundleIdentifier": "com.xarber.schoolmanager", "CFBundleSupportedPlatforms": ["iPhoneSimulator"]}
            (installed / "Info.plist").write_bytes(plistlib.dumps(info))
            for invalid in (None, b"expired"):
                if invalid:
                    (installed / "main.jsbundle").write_bytes(invalid)
                with self.assertRaisesRegex(RuntimeError, "embedded bundle"):
                    installed_app(simctl, "device", bundle)
            (installed / "main.jsbundle").write_bytes(b"preview")
            for family in ("CFBundleIcons", "CFBundleIcons~ipad"):
                with self.assertRaisesRegex(RuntimeError, "Missing alternate icons"):
                    installed_app(simctl, "device", bundle)
                icons = {name: {} for name in ("IconDefault", "IconExams", "IconRainbow", "IconRedgradient")}
                info[family] = {"CFBundleAlternateIcons": icons}
                (installed / "Info.plist").write_bytes(plistlib.dumps(info))
            installed_app(simctl, "device", bundle)
            info["CFBundleSupportedPlatforms"] = ["iPhoneOS"]
            (installed / "Info.plist").write_bytes(plistlib.dumps(info))
            with self.assertRaisesRegex(RuntimeError, "Unexpected simulator"):
                installed_app(simctl, "device", bundle)

    def test_retry_only_when_a_timed_out_launch_has_produced_nothing(self):
        with TemporaryDirectory() as root:
            directory = Path(root)
            delayed = subprocess.TimeoutExpired("launch", 360)
            simulator = Mock(side_effect=[delayed, b""])
            with patch("device_previews.wait_for", side_effect=RuntimeError("No output")):
                launch_preview(simulator, "phone", directory)
            self.assertEqual(simulator.call_count, 2)
            self.assertEqual(simulator.call_args.args[:3], ("launch", "--terminate-running-process", "phone"))

            simulator = Mock(side_effect=delayed)
            def capture_started(check, reason, seconds):
                (directory / "tour-home-iphone-light-en.png").write_bytes(b"partial")
                self.assertTrue(check())

            with patch("device_previews.wait_for", side_effect=capture_started):
                launch_preview(simulator, "phone", directory)
            simulator.assert_called_once()
            with self.assertRaisesRegex(RuntimeError, "already contains"):
                launch_preview(simulator, "phone", directory)

    def test_launch_timeout_requires_fresh_output(self):
        with TemporaryDirectory() as root:
            documents = Path(root) / "Documents"
            documents.mkdir()
            manifest = documents / "screenshots.json"

            def simulate(_, tool, action, *args, **kwargs):
                if action == "list":
                    return b'{"devices":{"test.iOS-26":[{"isAvailable":true,"name":"iPad","udid":"tablet"}]}}'
                if action == "get_app_container":
                    return root.encode()
                if action == "launch":
                    self.assertGreater(kwargs["timeout"], 120)
                    # The client stopped waiting after the renderer had
                    # already started. Do not interrupt the same run.
                    (documents / "tour-home-ipad-light-en.png").write_bytes(b"partial")
                    raise subprocess.TimeoutExpired(action, kwargs["timeout"])
                return b""

            def finish(device, read, directory, probe):
                self.assertTrue(callable(probe))
                self.assertEqual(device, "ipad")
                self.assertEqual(directory, documents)
                self.assertEqual(read("screenshots.json"), b"")
                (documents / "tour-home-ipad-light-en.png").unlink()
                manifest.write_bytes(b'{"captures":[]}')
                self.assertEqual(read("screenshots.json"), manifest.read_bytes())

            def confirm(uid, suite, case):
                self.assertEqual((uid, suite, case), ("tablet", "IconUITests", "testConfirmAppearance"))
                self.assertTrue(manifest.is_file())
                (documents / "launcher.txt").write_text("IconExams")

            with patch("device_previews.run", simulate), patch("device_previews.verify_installed_app"), \
                    patch("device_previews.school_images") as schools, \
                    patch("device_previews.exercise", side_effect=confirm) as exercise, \
                    patch("device_previews.collect", side_effect=finish) as collect:
                apple("ipad", Path("test.app"))
                exercise.assert_called_once()
                schools.assert_called_once()
                with self.assertRaisesRegex(RuntimeError, "already contains"):
                    apple("ipad", Path("test.app"))
                self.assertEqual(collect.call_count, 1)

                manifest.unlink()
                (documents / "launcher.txt").unlink()
                exercise.side_effect = lambda *_: (documents / "launcher.txt").write_text("Unexpected icon")
                with self.assertRaisesRegex(RuntimeError, "Alternate icon failed"):
                    apple("ipad", Path("test.app"))
                manifest.unlink()
                (documents / "launcher.txt").unlink()
                collect.side_effect = RuntimeError("No completed screenshot manifest")
                with self.assertRaisesRegex(RuntimeError, "No completed"):
                    apple("ipad", Path("test.app"))

    def test_shutdown_timeout_preserves_initial_failure(self):
        def simulate(_, tool, action, *args, **kwargs):
            self.assertEqual(tool, "simctl")
            if action == "list":
                return b'{"devices":{"test.iOS-26":[{"isAvailable":true,"name":"iPhone","udid":"test"}]}}'
            if action == "bootstatus":
                self.assertGreater(kwargs["timeout"], 360)
                return b""
            if action == "shutdown":
                raise subprocess.TimeoutExpired(action, 90)
            raise RuntimeError("installation failed")

        with patch("device_previews.run", simulate):
            with self.assertRaisesRegex(RuntimeError, "installation failed"):
                apple("iphone", Path("test.app"))

    def test_available_runtime_and_device_family(self):
        devices = {
            "test.iOS-19-9": [{"name": "iPhone Alpha", "isAvailable": True}],
            "test.iOS-19-10": [
                {"name": "iPhone Beta Max", "isAvailable": True}, {"name": "iPhone Beta", "isAvailable": True},
                {"name": "iPad Air", "isAvailable": True},
            ],
            "test.iOS-20-0": [{"name": "iPhone New", "isAvailable": False}],
            "test.tvOS-21-0": [{"name": "iPhone Extra", "isAvailable": True}],
        }
        self.assertEqual(choose_simulator(devices, "iPhone")["name"], "iPhone Beta")
        self.assertEqual(choose_simulator(devices, "iPad")["name"], "iPad Air")
        with self.assertRaises(RuntimeError):
            choose_simulator({}, "iPhone")

    def test_taps_require_an_actual_visible_control(self):
        def target(bounds):
            return coordinates(ElementTree.Element("node", bounds=bounds))

        self.assertEqual(target("[45,102][385,149]"), ("215", "125"))
        for bounds in ("[0,0][0,0]", "[25,96][5,95]", "[0,0]", "[]", ""):
            with self.assertRaises(ValueError):
                target(bounds)

    def test_directory_checks_use_the_installed_form_and_reject_unverified_rows(self):
        title = ElementTree.Element("node", package=PACKAGE, text="Email istituzionale", bounds="[0,50][600,94]")
        field = ElementTree.Element("node", package=PACKAGE, bounds="[5,108][610,249]",
                                    **{"resource-id": "school-address"})
        self.assertIsNone(school_heights([title]))
        self.assertEqual(school_heights([title, field]), (44, 141))
        for name in ("Not enrolled", "Suspended school"):
            row = ElementTree.Element("node", package=PACKAGE, **{"content-desc": name + ", Verona"})
            with self.assertRaisesRegex(RuntimeError, "unverified"):
                school_heights([title, field, row])

    def test_the_idle_post_editor_is_below_the_timeline_with_no_submit_button(self):
        app = ElementTree.Element("node", package=PACKAGE, bounds="[0,0][1080,1800]")
        editor = ElementTree.Element("node", {"package": PACKAGE, "resource-id": "school-post-draft",
                                             "bounds": "[30,1560][890,1690]"})
        submit = ElementTree.Element("node", package="other", text="Pubblica", bounds="[900,1560][1000,1690]")
        self.assertIsNone(post_editor([app]))
        self.assertEqual(post_editor([app, editor, submit]), ("460", "1625"))
        submit.set("package", PACKAGE)
        with self.assertRaisesRegex(RuntimeError, "empty feed"):
            post_editor([app, editor, submit])
        editor.set("bounds", "[30,100][890,230]")
        with self.assertRaisesRegex(RuntimeError, "below the timeline"):
            post_editor([app, editor])

    def test_private_answer_must_fit_the_short_board_and_clear_the_keyboard(self):
        board = ElementTree.Element("node", package=PACKAGE, bounds="[0,320][1080,530]", **{"resource-id": "notice-board"})
        field = ElementTree.Element("node", package=PACKAGE, bounds="[32,374][1048,530]", focused="true",
                                    **{"resource-id": "notice-answer"})
        edge = ElementTree.Element("node", package=PACKAGE, text="Keyboard edge 1210")
        self.assertTrue(private_answer([board, field, edge]))
        self.assertFalse(private_answer([board, field]))
        field.set("focused", "false")
        self.assertFalse(private_answer([board, field, edge]))
        field.set("focused", "true")
        field.set("bounds", "[32,488][1048,530]")
        with self.assertRaisesRegex(RuntimeError, "Clipped answer"):
            private_answer([board, field, edge])
        field.set("bounds", "[32,374][1048,530]")
        edge.set("text", "Keyboard edge 515")
        with self.assertRaisesRegex(RuntimeError, "Clipped answer"):
            private_answer([board, field, edge])

    def test_chat_send_must_clear_the_keyboard_on_the_active_app(self):
        state = ElementTree.Element("node", package=PACKAGE, text="Draft ready")
        edge = ElementTree.Element("node", package=PACKAGE, text="Keyboard edge 1264")
        send = ElementTree.Element("node", {
            "package": PACKAGE, "content-desc": "Invia", "bounds": "[910,1100][1040,1240]",
            "enabled": "true", "clickable": "true",
        })
        self.assertIsNone(chat_send([state, send]))
        self.assertIsNone(chat_send([edge, send]))
        self.assertEqual(chat_send([state, edge, send]), ("975", "1170"))
        send.set("bounds", "[910,1190][1040,1330]")
        with self.assertRaisesRegex(RuntimeError, "Keyboard covers Invia"):
            chat_send([state, edge, send])
        send.set("enabled", "false")
        self.assertIsNone(chat_send([state, edge, send]))
        send.set("enabled", "true")
        send.set("package", "keyboard")
        self.assertIsNone(chat_send([state, edge, send]))

    def test_school_post_requires_the_edited_mention_and_its_own_enabled_button(self):
        state = ElementTree.Element("node", package=PACKAGE, text="Draft ready")
        edge = ElementTree.Element("node", package=PACKAGE, text="Keyboard edge 1264")
        post = ElementTree.Element("node", {
            "package": PACKAGE, "content-desc": "Pubblica", "bounds": "[694,399][910,521]",
            "enabled": "true", "clickable": "true",
        })
        nodes = [state, edge, post]
        self.assertIsNone(chat_send(nodes, reply=True))
        state.set("text", "Reply ready")
        self.assertEqual(chat_send(nodes, reply=True), ("802", "460"))
        self.assertIsNone(chat_send(nodes))
        self.assertIsNone(chat_send(nodes, classroom=True))
        state.set("text", "Class ready")
        self.assertEqual(chat_send(nodes, classroom=True), ("802", "460"))
        state.set("text", "Reply ready")
        post.set("content-desc", "Invia")
        self.assertIsNone(chat_send(nodes, reply=True))

    def test_text_samples_keep_only_six_numeric_measurements(self):
        samples = "raw line\n1.75 1.75 1.75 63.0 64.3 64.0\n5.0 25.0\n1.0 1.0 1.0 41.0 41.0 0.0 extra"
        self.assertEqual(text_samples(samples), [(1.75, 1.75, 1.75, 63.0, 64.3, 64.0)])
        self.assertEqual(text_samples(""), [])

    def test_sample_editors_are_checked_before_typing_or_scrolling_the_feed(self):
        def replay(first, last):
            tap, enter, find = Mock(), Mock(), Mock()
            find.side_effect = [
                ElementTree.Element("node", {"bounds": first}), None, None,
                ElementTree.Element("node", {"bounds": last}),
            ]
            check_sample_posts(tap, find, enter, rectangle, 2400)
            enter.assert_called_once_with("Post to your class", "DemoDraft")
            find.assert_any_call("DemoDraft", field=True)
            find.assert_called_with("What’s happening?", field=True)
            tap.assert_any_call("Notices")

        low = "[150,2070][1040,2180]"
        replay(low, low)
        with self.assertRaisesRegex(RuntimeError, "bottom"):
            replay("[150,310][1040,420]", low)
        with self.assertRaisesRegex(RuntimeError, "bottom"):
            replay(low, "[150,2330][1040,2440]")

    def test_guest_agenda_rechecks_the_same_day_in_a_fresh_android_tree(self):
        today = "Today, 1 January 2027"
        other = "15 February 2027"

        def replay(selected):
            screens = iter([
                ("Next month", False), (today, True), ("15 January 2027", False),
                (other, False), (other, True), ("15 January 2027", False),
                ("Next month", False), (today, selected),
            ])

            def find(label, **options):
                name, active = next(screens)
                item = ElementTree.Element("node", {"content-desc": name, "selected": str(active).lower()})
                self.assertIs(match_node([item], label), item)
                return item

            taps = Mock()
            check_agenda(taps, find)
            taps.assert_any_call(other)
            self.assertEqual(taps.call_args.args, ("Home",))

        replay(True)
        with self.assertRaisesRegex(RuntimeError, "repeated shortcut"):
            replay(False)

    def test_guest_scroll_reverses_for_a_missed_restore_control(self):
        nodes = [ElementTree.Element("node", scrollable="true")]
        gestures = [reveal_control(nodes, 1080, 2400, attempt) for attempt in range(10)]
        self.assertTrue(all(int(move[3]) > int(move[5]) for move in gestures[:5]))
        self.assertTrue(all(int(move[3]) < int(move[5]) for move in gestures[5:]))
        self.assertEqual(gestures[0][3], gestures[-1][5])
        self.assertIsNone(reveal_control(nodes, 1080, 2400, 10))
        self.assertIsNone(reveal_control([], 1080, 2400, 0))

    def test_guest_scroll_skips_a_restore_action_until_it_has_an_area(self):
        labels = [
            '<node text="Restore" bounds="[2,1900][820,1900]" />',
            '<node text="Restore" bounds="[0,0][0,0]" />',
            '<node text="Restore" visible-to-user="false" bounds="[30,80][200,168]" />',
            '<node text="Restore" bounds="[30,460][200,560]" />',
        ]

        def find(rows):
            output = ("<hierarchy>" + "".join(rows) + "</hierarchy>").encode()
            return match_node(screen(lambda *args, **kwargs: output), "Restore")

        self.assertIsNone(find(labels[:-1]))
        self.assertEqual(coordinates(find(labels)), ("115", "510"))


class GuestTests(unittest.TestCase):
    def test_removed_subject_waits_for_stable_bounds_and_retries_only_the_disclosure(self):
        moving = ElementTree.Element("node", text="Deleted items", bounds="[0,40][160,100]")
        settled = ElementTree.Element("node", text="Deleted items", bounds="[0,90][160,150]")
        subject = ElementTree.Element("node", text="Geometry")
        press = Mock()
        locate = Mock(side_effect=[moving, settled, settled, settled, settled])
        visible = Mock(side_effect=[[settled], [settled], [settled], [settled, subject]])
        open_deleted_subject(locate, visible, press)
        self.assertEqual([call.args[0] for call in press.call_args_list], [settled, settled])

    def test_deleted_subject_never_uses_an_empty_list_as_recovery_evidence(self):
        row = ElementTree.Element("node", text="Deleted items", bounds="[0,40][160,100]")
        empty = ElementTree.Element("node", text="Nothing to restore.")
        press = Mock()
        with self.assertRaisesRegex(RuntimeError, "empty"):
            open_deleted_subject(lambda: row, lambda: [row, empty], press)
        press.assert_called_once_with(row)
        with self.assertRaisesRegex(RuntimeError, "did not reveal"):
            open_deleted_subject(lambda: row, lambda: [row], Mock())

    def test_guest_runner_fails_closed_on_ambiguous_or_empty_builds(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            products = root / "Build" / "Products"
            products.mkdir(parents=True)
            with self.assertRaisesRegex(RuntimeError, "Expected one"):
                guest_plan(root)
            plan = products / "SchoolManagerGuest_iphonesimulator.xctestrun"
            plan.touch()
            with self.assertRaisesRegex(RuntimeError, "empty"):
                guest_plan(root)
            plan.write_text("test")
            self.assertEqual(guest_plan(root), plan)
            (products / "Other.xctestrun").touch()
            with self.assertRaisesRegex(RuntimeError, "Expected one"):
                guest_plan(root)

    def test_both_guests_use_one_prepared_app_without_rebuilding(self):
        devices = [{"name": "iPhone 17", "isAvailable": True, "udid": "phone"},
                   {"name": "iPad (A16)", "isAvailable": True, "udid": "tablet"}]
        inventory = json.dumps({"devices": {"test.iOS-26": devices}}).encode()
        plan = Path("SchoolManagerGuest_iphonesimulator.xctestrun")
        passed = "Test Case '-[SchoolManagerGuest.GuestUITests testReopenLocalLesson]' passed.\n** TEST EXECUTE SUCCEEDED **"
        result = subprocess.CompletedProcess([], 0, stdout=passed)
        env = {"EXPO_PUBLIC_API_URL": "https://school.invalid", "RUNNER_TEMP": "unused"}
        with patch("ios_guest.validate_runner"), patch.dict("os.environ", env), patch("ios_guest.guest_plan", return_value=plan):
            with patch("ios_guest.run", return_value=inventory) as sim, \
                    patch("ios_guest.failed_preview") as capture, \
                    patch("simulator_ui.subprocess.run", return_value=result) as invoke:
                guest("iphone")
                guest("ipad")
                capture.assert_not_called()
                self.assertEqual([call.args[2] for call in sim.call_args_list], ["list", "bootstatus", "shutdown"] * 2)
                self.assertEqual(invoke.call_count, 2)
                for uid, call in zip(("phone", "tablet"), invoke.call_args_list):
                    command = call.args[0]
                    self.assertEqual(command[:4], ["xcodebuild", "test-without-building", "-xctestrun", plan])
                    self.assertIn("platform=iOS Simulator,id=" + uid, command)
                    self.assertEqual(command[command.index("-destination-timeout") + 1], "90")
                    self.assertIn("-only-testing:SchoolManagerGuest/GuestUITests/testReopenLocalLesson", command)
                result.stdout = "** TEST EXECUTE SUCCEEDED **"
                with self.assertRaisesRegex(RuntimeError, "did not confirm"):
                    guest("iphone")
                capture.assert_called_once()
                device, frame = capture.call_args.args
                self.assertEqual(device, "iphone")
                with patch("ios_guest.apple_frame", return_value=b"frame") as screenshot:
                    self.assertEqual(frame(), b"frame")
                self.assertEqual(screenshot.call_args.args[1], "phone")
                self.assertEqual(sim.call_args.args[2:4], ("shutdown", "phone"))

    def test_safari_starts_the_site_before_boot_and_checks_it_before_installation(self):
        steps = []

        @contextmanager
        def site():
            steps.append("start")
            yield lambda: steps.append("manifest")
            steps.append("offline")

        def simulate(_, tool, action, *args, **kwargs):
            self.assertEqual(tool, "simctl")
            if action == "list":
                return b'{"devices":{"test.iOS-26":[{"isAvailable":true,"name":"iPhone","udid":"test"}]}}'
            steps.append(action)
            return b""

        def exercise(uid, suite, case):
            self.assertEqual((uid, suite), ("test", "SafariUITests"))
            steps.append(case)

        with patch("safari_pwa.validate_runner"), patch.dict("os.environ", {"EXPO_PUBLIC_API_URL": "https://school.invalid"}):
            with patch("safari_pwa.serve", site), patch("safari_pwa.run", simulate), patch("safari_pwa.exercise", exercise):
                safari("iphone")
        self.assertEqual(steps, ["start", "manifest", "bootstatus", "manifest", "testInstallFromSafari",
                                 "offline", "testReopenWithoutServer", "shutdown"])

    def test_preview_reads_the_manifest_directly_after_boot_and_rejects_an_exited_server(self):
        with patch("installation_preview.listening", side_effect=[False, True, False]) as port, \
                patch("installation_preview.subprocess.Popen") as start, \
                patch("installation_preview.has_manifest", side_effect=[True, False, True]) as read, \
                patch("device_previews.time.sleep"):
            server = start.return_value.__enter__.return_value
            server.poll.return_value = None
            with serve() as confirm:
                confirm()
                confirm()
                self.assertEqual(read.call_count, 3)
                self.assertEqual(port.call_count, 2)
                server.poll.return_value = 1
                with self.assertRaisesRegex(RuntimeError, "exited"):
                    confirm()
                server.poll.return_value = None
            server.terminate.assert_called_once()
            self.assertEqual(port.call_count, 3)

    def test_simulator_discovery_can_recover_once_without_reinstalling_the_site(self):
        error = "xcodebuild: error: Unable to find a device matching the provided destination specifier:"
        success = "Test Case '-[SchoolPreviewTests.SafariUITests testReopenWithoutServer]' passed.\n** TEST SUCCEEDED **"
        results = [Mock(returncode=70, stdout=error), Mock(returncode=0), Mock(returncode=0, stdout=success)]
        with patch.dict("os.environ", {"RUNNER_TEMP": "/runner"}), patch("simulator_ui.subprocess.run", side_effect=results) as run:
            simulator_test("same-device", "SafariUITests", "testReopenWithoutServer")
        first, boot, second = [call.args[0] for call in run.call_args_list]
        self.assertIn("platform=iOS Simulator,id=same-device", first)
        self.assertIn("-only-testing:SchoolPreviewTests/SafariUITests/testReopenWithoutServer", first)
        self.assertEqual(boot, ["xcrun", "simctl", "bootstatus", "same-device", "-b"])
        self.assertEqual(first, second)

    def test_simulator_accessibility_timeout_before_the_first_case(self):
        error = ("Testing failed:\n\tSchoolPreviewTests-Runner (6606) encountered an error "
                 "(The test runner failed to initialize for UI testing. "
                 "(Underlying Error: Timed out waiting for AX loaded notification))\n\n** TEST FAILED **")
        passed = "Test Case '-[SchoolPreviewTests.IconUITests testConfirmAppearance]' passed.\n** TEST SUCCEEDED **"
        failed = Mock(returncode=65, stdout=error)
        responses = [failed, Mock(returncode=0), Mock(returncode=0, stdout=passed)]
        with patch.dict("os.environ", {"RUNNER_TEMP": "/runner"}), \
                patch("simulator_ui.subprocess.run", side_effect=responses) as invoke:
            simulator_test("phone", "IconUITests", "testConfirmAppearance")
        first, boot, second = [call.args[0] for call in invoke.call_args_list]
        self.assertEqual(boot, ["xcrun", "simctl", "bootstatus", "phone", "-b"])
        self.assertEqual(first, second)

        # A second setup failure, a missing case or a failed assertion must stay visible.
        started = "Test Case '-[SchoolPreviewTests.IconUITests testConfirmAppearance]' started.\n"
        for output, attempts in [
                (error, 3), (started + error, 1), ("Test Suite 'IconUITests' started\n" + error, 1),
                ("Testing started\n" + error, 1), ("XCTAssertTrue failed\n" + error, 1),
                ("School Manager crashed\n" + error, 1), ("Executed 1 test\n" + error, 1),
                ("error: build failed\n" + error, 1), (error + "\n" + error, 1),
                (error.replace("notification))", "notification))\n\tAnother failure"), 1),
                (error.replace("AX loaded", "an unrelated"), 1),
                (error.replace("SchoolPreviewTests-Runner", "Other-Runner"), 1)]:
            with self.subTest(message=output), patch.dict("os.environ", {"RUNNER_TEMP": "/runner"}):
                with patch("simulator_ui.subprocess.run", return_value=Mock(returncode=65, stdout=output)) as run:
                    with self.assertRaisesRegex(RuntimeError, "did not confirm"):
                        simulator_test("phone", "IconUITests", "testConfirmAppearance")
                    self.assertEqual(run.call_count, attempts)

        for result in ("** TEST SUCCEEDED **", passed.replace("testConfirmAppearance", "testOther")):
            responses = [failed, Mock(returncode=0), Mock(returncode=0, stdout=result)]
            with patch.dict("os.environ", {"RUNNER_TEMP": "/runner"}), \
                    patch("simulator_ui.subprocess.run", side_effect=responses):
                with self.assertRaisesRegex(RuntimeError, "did not confirm"):
                    simulator_test("phone", "IconUITests", "testConfirmAppearance")

    def test_simulator_discovery_never_repeats_a_started_test_or_hides_a_failure(self):
        error = "xcodebuild: error: Unable to find a device matching the provided destination specifier:"
        for output, attempts in [(error, 3), ("Test Case 'testInstallFromSafari' started.\n" + error, 1),
                                 ("Testing started\n" + error, 1), ("** TEST FAILED **", 1), ("Compilation failed", 1)]:
            with self.subTest(output=output), patch.dict("os.environ", {"RUNNER_TEMP": "/runner"}):
                with patch("simulator_ui.subprocess.run", return_value=Mock(returncode=70, stdout=output)) as run:
                    with self.assertRaisesRegex(RuntimeError, "did not confirm"):
                        simulator_test("same-device", "SafariUITests", "testInstallFromSafari")
                    self.assertEqual(run.call_count, attempts)

    def test_a_listening_port_is_not_proof_of_a_ready_installable_export(self):
        with patch("installation_preview.HTTPConnection") as client:
            response = client.return_value.getresponse.return_value
            response.status = 200
            valid = {"name": "School Manager", "display": "standalone", "start_url": "/"}
            response.read.return_value = json.dumps(valid)
            self.assertTrue(has_manifest())
            for other in ({"name": "Other"}, {"display": "browser"}, {"start_url": "/other"}):
                response.read.return_value = json.dumps({**valid, **other})
                self.assertFalse(has_manifest())
            response.read.return_value = b"<!doctype html>"
            self.assertFalse(has_manifest())
            response.status = 503
            self.assertFalse(has_manifest())
            client.return_value.request.side_effect = TimeoutError()
            self.assertFalse(has_manifest())
            self.assertEqual(client.return_value.close.call_count, 7)

    def test_simulator_result_needs_an_executed_guest_test(self):
        title = "Test Case '-[SchoolManagerGuest.GuestUITests testReopenLocalLesson]' passed (15 seconds)"
        self.assertTrue(guest_passed(title + "\n** TEST SUCCEEDED **"))
        self.assertFalse(guest_passed(title))
        self.assertFalse(guest_passed("** TEST SUCCEEDED **"))
        self.assertFalse(guest_passed(title.replace("passed", "failed") + "\n** TEST SUCCEEDED **"))

    def test_prebuilt_guest_reports_test_execute_and_requires_the_named_case(self):
        title = "Test Case '-[SchoolManagerGuest.GuestUITests testReopenLocalLesson]' passed (183.431 seconds)."
        receipt = "** TEST EXECUTE SUCCEEDED **"
        self.assertTrue(guest_passed(title + "\n" + receipt, prebuilt=True))
        self.assertFalse(guest_passed(title + "\n" + receipt))
        self.assertFalse(guest_passed(receipt, prebuilt=True))
        self.assertFalse(guest_passed(title.replace("passed", "failed") + "\n" + receipt, prebuilt=True))
        self.assertFalse(guest_passed(title + "\n** TEST EXECUTE FAILED **", prebuilt=True))
        self.assertFalse(guest_passed(title + "\n" + receipt, "testDifferentCase", prebuilt=True))

    def test_offline_web_app_check_requires_a_new_launch(self):
        title = "Test Case '-[SchoolPreviewTests.SafariUITests testInstallFromSafari]' passed."
        output = title + "\n** TEST SUCCEEDED **"
        self.assertTrue(guest_passed(output, "testInstallFromSafari"))
        self.assertFalse(guest_passed(output, "testReopenWithoutServer"))
        self.assertFalse(guest_passed(output.replace("passed", "failed"), "testInstallFromSafari"))

        with patch("installation_preview.listening", return_value=True), patch("installation_preview.subprocess.Popen") as start:
            with self.assertRaisesRegex(RuntimeError, "already in use"), serve():
                self.fail("An unrelated listener must never be treated as the preview")
            start.assert_not_called()

        with patch("installation_preview.listening", side_effect=[False, True, True]), patch("installation_preview.subprocess.Popen") as start:
            server = start.return_value.__enter__.return_value
            server.poll.return_value = None
            with self.assertRaisesRegex(RuntimeError, "still active"), serve():
                server.terminate.assert_not_called()
            server.terminate.assert_called_once()

    def test_local_server_exit_fails_before_interacting_with_safari(self):
        with patch("installation_preview.listening", return_value=False), patch("installation_preview.subprocess.Popen") as start:
            server = start.return_value.__enter__.return_value
            server.poll.return_value = 5
            with self.assertRaisesRegex(RuntimeError, r"exited before starting \(5\)"), serve():
                self.fail("Cannot start Safari after a server crash")
            server.wait.assert_called_once()

    def test_guest_requires_the_test_only_emulator_and_release_mode(self):
        require_disposable("1", "pkgFlags=[ TEST_ONLY HAS_CODE ]")
        for device, flags in [("0", "TEST_ONLY"), ("1", "HAS_CODE"), ("1", "DEBUGGABLE TEST_ONLY")]:
            with self.assertRaises(RuntimeError):
                require_disposable(device, flags)

    def test_guest_requires_the_unsaved_text_and_its_label_in_the_same_frame(self):
        label = ElementTree.Element("node", {"text": "Title", "class": "android.widget.TextView",
                                             "bounds": "[84,466][996,520]"})
        field = ElementTree.Element("node", {"text": "Triangles", "class": "android.widget.EditText",
                                             "content-desc": "Title", "bounds": "[84,535][996,661]"})
        self.assertEqual(lesson_heights([field, label], rectangle), (54, 126))
        field.set("bounds", "[84,600][996,726]")
        self.assertEqual(lesson_heights([label, field], rectangle), (54, 126))
        self.assertIsNone(lesson_heights([field], rectangle))
        field.set("hint", "Triangles")
        field.set("text", "")
        self.assertIsNone(lesson_heights([label, field], rectangle))

    def test_guest_text_resize_requires_a_redraw_and_restores_the_original_setting(self):
        shell = Mock(return_value="1.0")
        normal, large = (54, 126), (87, 148)
        draft = Mock(side_effect=[normal, normal, large, large, normal])
        resume = Mock()
        check_text_size(shell, draft, resume)
        resume.assert_not_called()
        self.assertEqual(draft.call_count, 5)
        shell.assert_any_call("settings", "put", "system", "font_scale", "1.75")
        shell.assert_called_with("settings", "put", "system", "font_scale", "1.0")

        for unchanged in [normal, (87, 126), (54, 148), (50, 121)]:
            with self.subTest(unchanged=unchanged), self.assertRaisesRegex(RuntimeError, "did not adapt"):
                check_text_size(shell, Mock(side_effect=[normal] + [unchanged] * 6 + [large]), resume)
            resume.assert_called_once_with()
            resume.reset_mock()
            shell.assert_called_with("settings", "put", "system", "font_scale", "1.0")

        with self.assertRaisesRegex(RuntimeError, "return to the original"):
            check_text_size(shell, Mock(side_effect=[normal] + [large] * 7), resume)
        shell = Mock(return_value="1.75")
        check_text_size(shell, Mock(side_effect=[large, normal, large]), resume)
        shell.assert_any_call("settings", "put", "system", "font_scale", "1.0")
        shell.assert_called_with("settings", "put", "system", "font_scale", "1.75")

        shell = Mock(return_value="null")
        with self.assertRaisesRegex(RuntimeError, "missing title"):
            check_text_size(shell, Mock(side_effect=[normal, RuntimeError("missing title")]), resume)
        shell.assert_called_with("settings", "delete", "system", "font_scale")

    def test_type_in_the_enabled_editor_not_the_label_or_a_hidden_field(self):
        label = ElementTree.Element("node", text="Title")
        hidden = ElementTree.Element("node", {"hint": "Title", "visible-to-user": "false"})
        field = ElementTree.Element("node", {"content-desc": "Title", "class": "android.widget.EditText"})
        self.assertIs(match_node([label, hidden, field], "Title", field=True), field)
        self.assertIs(match_node([label, hidden, field], "Title"), label)
        field.set("enabled", "false")
        self.assertIsNone(match_node([hidden, field], "Title"))

    def test_report_does_not_convert_missing_samples_into_zero(self):
        self.assertEqual(elapsed_ms("Status: ok\nTotalTime: 812\nWaitTime: 830\n"), 812)
        self.assertIsNone(elapsed_ms("Status: ok\nWaitTime: 400\n"))
        with self.assertRaises(RuntimeError):
            elapsed_ms("Status: timeout")
        self.assertEqual(memory_mib(" TOTAL PSS: 1536  TOTAL RSS: 2180"), 1.5)
        self.assertIsNone(memory_mib(" TOTAL RSS: 123"))
        self.assertIsNone(frame_summary("Flags,IntendedVsync,FrameCompleted\n0,200,100"))
        frames = """Flags,IntendedVsync,Other,FrameCompleted,
0,20000000,0,32300000,
0,20000000,0,40000000,
1,20000000,0,50000000,
0,20,0,9223372036854775807,
0,30,0,0,
"""
        self.assertEqual(frame_summary(frames), {"frames": 2, "medianMs": 16.15, "p95Ms": 20.0})


if __name__ == "__main__":
    unittest.main()
