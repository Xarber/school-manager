"""A signed-out exercise for a fresh, test-only emulator installation."""
# SPDX-License-Identifier: AGPL-3.0-only
from __future__ import annotations

import json
import math
import re
from statistics import median
import time


def elapsed_ms(activity):
    # ActivityManager's TotalTime is first display, not time to interaction.
    if not re.search(r"^Status:\s*ok\s*$", activity, re.M):
        raise RuntimeError("The Android activity did not launch")
    match = re.search(r"^TotalTime:\s*(\d+)\s*$", activity, re.M)
    return int(match[1]) if match else None


def memory_mib(report):
    match = re.search(r"\bTOTAL PSS:\s*(\d+)\b", report)
    return round(int(match[1]) / 1024, 2) if match else None


def frame_summary(report):
    """Ignore nonstandard frames and incomplete timestamps from the ring buffer."""
    durations = []
    deadlines = []
    # Keep raw intervals separate. Neither an emulator's presentation
    # delay nor the rendering thread's wait is a JavaScript measurement.
    offsets = {
        "intendedToInput": ("IntendedVsync", "HandleInputStart"),
        "inputToSyncQueue": ("HandleInputStart", "SyncQueued"),
        "syncWait": ("SyncQueued", "SyncStart"),
        "syncToSwap": ("SyncStart", "SwapBuffers"),
        "intendedToSwap": ("IntendedVsync", "SwapBuffers"),
        "swapToCompletion": ("SwapBuffers", "FrameCompleted"),
    }
    intervals = {name: [] for name in offsets}
    columns = []
    for line in report.splitlines():
        cells = line.strip().rstrip(",").split(",")
        if cells[0] == "Flags":
            columns = cells
        elif columns and len(cells) == len(columns):
            frame = dict(zip(columns, cells))
            try:
                if int(frame["Flags"]):
                    continue
                start = int(frame["IntendedVsync"])
                end = int(frame["FrameCompleted"])
            except (ValueError, KeyError):
                continue
            if not 0 < start < end < 2**63 - 1:
                continue
            durations.append((end - start) / 1_000_000)
            # FrameDeadline is an absolute timestamp. Some windows omit
            # it or use INT64_MAX. Keep their durations in the sample.
            try:
                deadline = int(frame["FrameDeadline"])
            except (ValueError, KeyError):
                deadline = 0
            if start < deadline < 2**63 - 1:
                deadlines.append(end > deadline)
            for name, (left, right) in offsets.items():
                try:
                    first, last = int(frame[left]), int(frame[right])
                except (ValueError, KeyError):
                    continue
                if start <= first <= last <= end:
                    intervals[name].append((last - first) / 1_000_000)
    if not durations:
        return None
    durations.sort()
    summary = {"frames": len(durations), "medianMs": round(median(durations), 2),
               "p95Ms": round(durations[math.ceil(0.95 * len(durations)) - 1], 2)}
    if deadlines:
        summary["deadlines"] = {"samples": len(deadlines), "late": sum(deadlines)}
    for name, samples in intervals.items():
        if samples:
            summary[name] = {"samples": len(samples), "medianMs": round(median(samples), 2)}
    return summary


def performance_sample(shell, package, stage, activity=None):
    """Keep process and frame measurements scoped to the guest app."""
    data = {"screen": stage, "pssMiB": memory_mib(shell("dumpsys", "meminfo", "-s", package)),
            "frameTimes": frame_summary(shell("dumpsys", "gfxinfo", package, "framestats"))}
    if activity is not None:
        data["initialDisplayMs"] = elapsed_ms(activity)
    # Each next sample should describe only the intervening navigation.
    shell("dumpsys", "gfxinfo", package, "reset")
    return data


def match_node(nodes, name, field=False):
    """Match an accessible control, never a caption next to a form field."""
    for node in nodes:
        if node.get("enabled") == "false" or node.get("visible-to-user") == "false":
            continue
        if field and node.get("class") != "android.widget.EditText":
            continue
        for attribute in ("content-desc", "text", "hint"):
            text = node.get(attribute, "").strip()
            if isinstance(name, str) and text == name:
                return node
            if not isinstance(name, str) and name.search(text):
                return node
    return None


def require_disposable(properties, package_dump):
    if properties != "1" or "TEST_ONLY" not in package_dump or "DEBUGGABLE" in package_dump:
        raise RuntimeError("Expected a test-only optimized build on a fresh emulator")


def lesson_heights(nodes, rectangle):
    """Measure the label and the typed title in the same frame, independent of scrolling."""
    field = match_node(nodes, "Triangles", field=True)
    title = next((node for node in nodes if node.get("class") == "android.widget.TextView"
                  and node.get("text") == "Title"), None)
    if field is None or field.get("text") != "Triangles" or title is None:
        return None

    def height(node):
        _, top, _, bottom = rectangle(node)
        return bottom - top

    return height(title), height(field)


def text_samples(output):
    """Keep only fixed-size probe values, never a line of device logs."""
    return [tuple(map(float, line.split())) for line in output.splitlines()
            if re.fullmatch(r"\d{1,3}\.\d+(?: \d{1,3}\.\d+){5}", line)]


def check_text_size(shell, read_draft, resume, form="Lesson"):
    """Exercise a live resize on a disposable device, before saving anything."""
    setting = ("system", "font_scale")
    previous = shell("settings", "get", *setting)
    if previous != "null" and not re.fullmatch(r"\d+(?:\.\d+)?", previous):
        raise RuntimeError("Unknown emulator font scale")
    enlarge = previous == "null" or float(previous) < 1.5
    target = "1.75" if enlarge else "1.0"
    original = read_draft()
    try:
        shell("settings", "put", *setting, target)
        # A settings write can finish before Android updates the activity.
        # A different scroll position alone does not demonstrate larger text.
        for _ in range(6):
            current = read_draft()
            small, large = (original, current) if enlarge else (current, original)
            if small[0] < large[0] and small[1] < large[1]:
                break
        else:
            setting_value = shell("settings", "get", *setting)
            print(f"Font scale {setting_value}. Label and input heights (px) {original} → {current}", flush=True)
            # Distinguish an update deferred until resume from a missing
            # resize. Returning from Home must not hide a foreground failure.
            resume()
            raise RuntimeError(f"The editor did not adapt in place. Heights after resume (px) {read_draft()}")
    finally:
        if previous == "null":
            shell("settings", "delete", *setting)
        else:
            shell("settings", "put", *setting, previous)
    for _ in range(6):
        if read_draft() == original:
            print(f"{form} label and input heights (px) {original} → {current} → {original}", flush=True)
            return
    raise RuntimeError(f"{form} did not return to the original text size")


def open_deleted_subject(locate, visible, press):
    """Wait for a settled disclosure and check the sample row before restoring it."""
    for attempt in range(2):
        row = locate()
        # A navigation transition can move the row between the dump and
        # the tap. Never retry a destructive action or a confirmation.
        for _ in range(4):
            current = locate()
            if row.get("bounds") == current.get("bounds"):
                break
            row = current
        else:
            raise RuntimeError("Deleted items kept moving after navigation")
        press(current)
        for _ in range(3):
            nodes = visible()
            if match_node(nodes, "Nothing to restore.") is not None:
                raise RuntimeError("Deleted items was empty after the subject restart")
            if match_node(nodes, "Geometry") is not None:
                return
            if match_node(nodes, "Restore") is not None or match_node(nodes, "Deleted items") is None:
                # The expanded row may be below the current viewport.
                return
        if attempt:
            raise RuntimeError("Deleted items did not reveal the removed subject")


def reveal_control(nodes, width, height, attempt):
    """Use short, overlapping moves and come back if expansion moved the target above us."""
    if not any(node.get("scrollable") == "true" for node in nodes):
        return None
    if attempt >= 10:
        return None
    # Keep the gesture inside the content, clear of the header and tab bar.
    x = str(width // 2)
    top, bottom = str(height * 2 // 5), str(height * 2 // 3)
    start, end = (bottom, top) if attempt < 5 else (top, bottom)
    return ("input", "swipe", x, start, x, end, "540")


def check_sample_posts(tap, node_for, enter, rectangle, height):
    """Look for the composer before any focus or scroll can bring it into view."""
    def editor(name):
        _, top, _, bottom = rectangle(node_for(name, field=True))
        if not height / 2 < top < bottom <= height:
            raise RuntimeError("The sample post field was not at the bottom of the screen")

    tap("Class chat", scroll=True)
    tap("Posts")
    editor("Post to your class")
    enter("Post to your class", "DemoDraft")
    tap("Notices")
    tap(re.compile(r"^Measuring frequency\b"))
    node_for("Tomorrow’s physics lesson is in Lab 2. Bring your notebook and a pencil.")
    tap("Posts")
    node_for("DemoDraft", field=True)
    tap("Back to class")
    tap("School feed", scroll=True)
    editor("What’s happening?")
    print("Sample post fields visible and draft retained after reading a notice.", flush=True)


def sample_booking(tap, node_for, enter, rectangle, height):
    """Scroll to the new time, then verify the sample resets on close."""
    tap("Try a sample class", scroll=True)
    tap(re.compile(r"^Exercises 8 to 12\b"), scroll=True)
    node_for("Homework done · 1 of 2")
    tap("Scheduled exams", scroll=True)
    tap(re.compile(r"\b15\b.*2027.*Seats available"), scroll=True)
    tap(re.compile(r"\b15\b.*2027.*Seats taken"), scroll=True)
    tap(re.compile(r"^Confirm .*\b15\b.*2027"), scroll=True)
    node_for(re.compile(r"^Your booking .*\b15\b.*2027"), scroll=True)
    tap("Close sample", scroll=True)
    tap("Try a sample class", scroll=True)
    node_for("Homework done · 0 of 2")
    check_sample_posts(tap, node_for, enter, rectangle, height)
    tap("Close sample")
    print("Sample homework, exam confirmation and reset passed.", flush=True)


def check_agenda(tap, node_for):
    """Pick a different day, then repeat the same Home shortcut."""
    tap(re.compile(r"^Today, .+Open in Calendar$"), scroll=True)
    node_for("Next month")
    today = node_for(re.compile(r"^Today, .+\b\d{4}$"), scroll=True)
    today_label = today.get("content-desc")
    if not today_label or today.get("selected") != "true":
        raise RuntimeError("The agenda did not open the selected day")
    # The fifteenth never appears in the overflow from an adjacent month.
    middle = re.compile(r"\b15\b.*\b\d{4}$")
    first = node_for(middle, scroll=True).get("content-desc")
    tap("Next month")
    following = node_for(middle, scroll=True).get("content-desc")
    if not first or not following or first == following:
        raise RuntimeError("The month control did not change the visible dates")
    tap(following)
    if node_for(following).get("selected") != "true":
        raise RuntimeError("The date selection is missing")
    tap("Previous month")
    node_for(first, scroll=True)
    tap("Home")
    tap(re.compile(r"^Today, .+Open in Calendar$"), scroll=True)
    node_for("Next month")
    if node_for(today_label, scroll=True).get("selected") != "true":
        raise RuntimeError("The repeated shortcut kept the other month's selection")
    tap("Home")
    print("Agenda shortcut, month paging, date selection and return to today passed.", flush=True)


def exercise(adb, package, screen, coordinates, rectangle):
    def shell(*args):
        return adb("shell", *args).decode(errors="replace").strip()

    def running():
        return bool(adb("shell", "pidof", package, required=False).strip())

    require_disposable(shell("getprop", "ro.kernel.qemu"), shell("dumpsys", "package", package))
    # Stay offline from the very first application launch through the restart.
    shell("cmd", "connectivity", "airplane-mode", "enable")
    shell("svc", "wifi", "disable")
    if shell("settings", "get", "global", "airplane_mode_on") != "1":
        raise RuntimeError("Airplane mode was not applied")

    size = re.search(r"(\d+)x(\d+)", shell("wm", "size"))
    if not size:
        raise RuntimeError("No emulator display")
    width, height = map(int, size.groups())
    metrics = []

    def node_for(label, field=False, scroll=False, timeout=32):
        deadline = time.monotonic() + timeout
        skips = 0
        while time.monotonic() < deadline:
            nodes = [node for node in screen(adb) if node.get("package") == package]
            found = match_node(nodes, label, field)
            if found is not None:
                return found
            gesture = reveal_control(nodes, width, height, skips) if scroll else None
            if gesture:
                shell(*gesture)
                skips += 1
            if not running():
                raise RuntimeError("Guest app exited while looking for " + str(label))
            time.sleep(0.35)
        raise RuntimeError(f"Could not find {label} in the offline app after {skips} scrolls")

    def tap(label, **options):
        shell("input", "tap", *coordinates(node_for(label, **options)))

    def read_draft():
        for _ in range(6):
            nodes = [node for node in screen(adb) if node.get("package") == package]
            sizes = lesson_heights(nodes, rectangle)
            if sizes:
                return sizes
            time.sleep(0.35)
        raise RuntimeError("Missing the unsaved title or its label in the lesson editor")

    def resume():
        shell("input", "keyevent", "KEYCODE_HOME")
        time.sleep(1)
        shell("am", "start", "-W", "-n", package + "/.MainActivity")

    def enter(label, value):
        if not value.isascii() or not value.isalnum():
            raise ValueError("Expected a plain sample label")
        tap(label, field=True)
        shell("input", "text", value)
        node_for(value, field=True)
        if "mInputShown=true" in shell("dumpsys", "input_method"):
            shell("input", "keyevent", "KEYCODE_BACK")

    def note(stage, activity=None):
        data = performance_sample(shell, package, stage, activity)
        metrics.append(data)
        print("Guest emulator sample", json.dumps(data), flush=True)

    def start():
        if running() or shell("settings", "get", "global", "airplane_mode_on") != "1":
            raise RuntimeError("Expected a cold, disconnected start")
        return shell("am", "start", "-W", "-n", package + "/.MainActivity")

    def subjects():
        tap("Registry")
        tap("Subjects", scroll=True)

    def remove_geometry():
        tap("Delete subject, Geometry", scroll=True)
        node_for(re.compile(r"^Delete .Geometry. on this device"), scroll=True)
        tap("Delete subject", scroll=True)

    # Use the actual localized form labels and normal navigation throughout.
    activity = start()
    tap("Continue", timeout=65)
    tap("Skip")
    node_for("Add subject")
    note("Home", activity)
    sample_booking(tap, node_for, enter, rectangle, height)
    check_agenda(tap, node_for)
    tap("Add subject")
    enter("Subject Name", "Geometry")
    tap("Create", scroll=True)
    node_for("Add a lesson, homework or exam")

    # Remove the empty subject from Registry. A fresh process must find
    # the tombstone and recover the same subject before it can host work.
    subjects()
    remove_geometry()
    node_for("No subjects yet.", scroll=True)
    shell("am", "force-stop", package)
    activity = start()
    node_for("Add subject", timeout=65)
    subjects()
    node_for("No subjects yet.", scroll=True)
    open_deleted_subject(
        lambda: node_for("Deleted items", scroll=True),
        lambda: [node for node in screen(adb) if node.get("package") == package],
        lambda node: shell("input", "tap", *coordinates(node)),
    )
    node_for("Geometry", scroll=True, timeout=60)
    tap("Restore", scroll=True, timeout=60)
    node_for(re.compile(r"^Restore .Geometry. with its original access settings"), scroll=True)
    # The panel grows twice, first from a spinner to a row, then to the
    # prompt. Both actions must stay tappable without rotating the phone.
    tap("Cancel", scroll=True)
    node_for("Geometry", scroll=True)
    tap("Restore", scroll=True)
    node_for(re.compile(r"^Restore .Geometry. with its original access settings"), scroll=True)
    tap("Restore", scroll=True, timeout=60)
    node_for("Delete subject, Geometry", scroll=True)
    tap("Home")
    node_for("Add a lesson, homework or exam")
    note("Restored subject", activity)
    print("Registry subject deletion, offline restart and restoration passed.", flush=True)

    tap("Add a lesson, homework or exam")
    tap("Add lesson")
    enter("Title", "Triangles")
    try:
        check_text_size(shell, read_draft, resume)
    finally:
        samples = adb("logcat", "-d", "-v", "raw", "-s", "SchoolGuestText:I", required=False)
        print("Font scales (requested, activity, surface), 16sp in pixels (Android, RN), editor px (0 if unfocused):",
              text_samples(samples.decode(errors="replace")), flush=True)
    print("The unsaved lesson survived a text size change.", flush=True)
    # Open and dismiss the real modal's time field before saving the lesson.
    tap(re.compile(r"^\d{1,2}:\d\d$"), scroll=True)
    for _ in range(10):
        if any(node.get("resource-id") == "android:id/button1" for node in screen(adb)):
            break
    else:
        raise RuntimeError("The lesson time picker did not appear")
    shell("input", "keyevent", "KEYCODE_BACK")
    tap("Create", scroll=True)
    lesson = re.compile(r"\bTriangles\b")
    node_for(lesson, scroll=True)
    note("Saved lesson")
    shell("am", "force-stop", package)
    activity = start()
    tap(lesson, scroll=True, timeout=65)
    node_for("Edit")
    note("Reopened lesson", activity)
    tap("Edit")
    node_for("Triangles", field=True)
    print("Offline introduction, subject, lesson, time picker and cold reopen passed.", flush=True)

    # Deleting a lesson must not take its subject or the next assignment
    # with it. Restart before restoring so an in-memory copy cannot pass.
    tap("Delete lesson", scroll=True)
    node_for(re.compile(r"^Delete .Triangles. on this device"), scroll=True)
    tap("Delete lesson", scroll=True)
    node_for("Lessons and exams", scroll=True)
    tap("Home")
    tap("Add a lesson, homework or exam")
    tap("Add homework")
    enter("Title", "Angles")
    tap("Create", scroll=True)
    assignment = re.compile(r"\bAngles\b")
    node_for(assignment, scroll=True)
    shell("am", "force-stop", package)
    start()
    node_for(assignment, scroll=True, timeout=65)
    if match_node(screen(adb), lesson):
        raise RuntimeError("The deleted lesson came back after a cold start")

    tap("Profile")
    tap(re.compile(r"^Offline Class,? Active"), scroll=True)
    tap("Deleted items", scroll=True)
    node_for(lesson, scroll=True)
    tap("Restore", scroll=True, timeout=60)
    node_for(re.compile(r"^Restore .Triangles. with its original access settings"), scroll=True)
    tap("Restore", scroll=True, timeout=60)
    node_for("Nothing to restore.", scroll=True)
    tap("Home")
    node_for(assignment, scroll=True)
    tap(lesson, scroll=True)
    tap("Edit")
    node_for("Triangles", field=True)
    if not any(row["pssMiB"] and row["frameTimes"] and row.get("initialDisplayMs") for row in metrics):
        raise RuntimeError("Missing emulator memory, timing or frame evidence")
    print("Offline homework and lesson deletion, restart and restoration passed.", flush=True)

    # The same action must refuse removal once the subject has work.
    shell("am", "force-stop", package)
    start()
    node_for(assignment, scroll=True, timeout=65)
    subjects()
    remove_geometry()
    node_for(re.compile(r"^This subject still has lessons, assignments or materials"), scroll=True)
    node_for("Delete subject, Geometry", scroll=True)
    tap("Home")
    node_for(assignment, scroll=True)
    node_for(lesson, scroll=True)
    print("Subject in use protected. Both the lesson and homework remain.", flush=True)
