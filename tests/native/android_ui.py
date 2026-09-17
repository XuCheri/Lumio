"""Small UIAutomator/ADB driver for a task-owned emulator (Python standard library)."""

import json
import re
import shlex
import subprocess
import time
import xml.etree.ElementTree as ET
from pathlib import Path


class SnapshotUnavailable(RuntimeError):
    """UIAutomator has not produced a current hierarchy yet; never reuse an old one."""


class AndroidUI:
    def __init__(self, adb, serial, port, output):
        if not re.fullmatch(r"emulator-\d+", serial):
            raise ValueError("Native tests require a disposable emulator, never a physical device")
        self.command = [str(adb), "-P", str(port), "-s", serial]
        self.output = Path(output)
        self.output.mkdir(parents=True, exist_ok=True)
        self.last_tree = None
        avd = self.shell("getprop", "ro.boot.qemu.avd_name")
        if not avd.startswith("lumio_native_"):
            raise ValueError("Refusing to operate on an emulator not owned by Lumio native tests")
        self.avd = avd

    def run(self, *args, binary=False, timeout=30):
        result = subprocess.run(self.command + list(args), capture_output=True, timeout=timeout)
        if result.returncode:
            detail = (result.stdout + result.stderr).decode(errors="replace")[-600:]
            raise RuntimeError(f"ADB {args[0]} failed ({result.returncode}): {detail}")
        return result.stdout if binary else result.stdout.decode("utf-8", errors="replace").strip()

    def shell(self, *args, **kwargs):
        # adb shell itself joins arguments; quote for the device shell, not the host shell.
        return self.run("shell", shlex.join([str(arg) for arg in args]), **kwargs)

    def tree(self):
        for attempt in range(2):
            try:
                # Never consume an earlier snapshot if the new dump fails.
                self.shell("rm", "-f", "/sdcard/lumio-native-window.xml")
                try:
                    dump = self.shell("uiautomator", "dump", "/sdcard/lumio-native-window.xml", timeout=10)
                except subprocess.TimeoutExpired as error:
                    with (self.output / "uiautomator-errors.log").open("a") as log:
                        log.write(f"Snapshot dump timed out after 10 seconds: {error}\n")
                    # Let find's existing deadline control another observation.
                    # Do not read a file the timed-out process may have left.
                    raise SnapshotUnavailable("UIAutomator current hierarchy timed out") from error
                xml = self.shell("cat", "/sdcard/lumio-native-window.xml")
                break
            except SnapshotUnavailable:
                raise
            except RuntimeError as error:
                with (self.output / "uiautomator-errors.log").open("a") as log:
                    log.write(f"Snapshot attempt {attempt + 1}: {error}\n")
                if attempt == 1:
                    if "cat: /sdcard/lumio-native-window.xml: No such file or directory" in str(error):
                        raise SnapshotUnavailable(f"UIAutomator produced no current hierarchy: {dump}") from error
                    raise
                # Android 36's dump process can die during Binder teardown.
                # Retry only this read, never a tap, login, export or other action.
                time.sleep(0.3)
        self.last_tree = ET.fromstring(xml)
        (self.output / "last-window.xml").write_text(xml, encoding="utf-8")
        # Preserve the blocking system dialog instead of reporting an unrelated
        # missing button after a long timeout. Never dismiss a crash to pass a test.
        if any(node.get("resource-id") == "android:id/aerr_close" for node in self.last_tree.iter("node")):
            title = next((node.get("text") for node in self.last_tree.iter("node")
                          if node.get("resource-id") == "android:id/alertTitle"), "unknown app")
            raise AssertionError(f"Android crash or ANR dialog: {title}")
        return self.last_tree

    @staticmethod
    def matches(node, label=None, resource=None, class_name=None):
        if label is not None and label not in (node.get("text"), node.get("content-desc")):
            return False
        if resource is not None and node.get("resource-id") != resource:
            return False
        if class_name is not None and node.get("class") != class_name:
            return False
        bounds = re.fullmatch(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", node.get("bounds", ""))
        return bool(bounds and int(bounds[3]) > int(bounds[1]) and int(bounds[4]) > int(bounds[2]))

    def find(self, label=None, resource=None, class_name=None, timeout=25):
        deadline = time.monotonic() + timeout
        while True:
            try:
                tree = self.tree()
            except SnapshotUnavailable:
                if time.monotonic() >= deadline:
                    raise
                # Use the existing find deadline, without replaying user actions.
                time.sleep(0.3)
                continue
            matches = self.targets(tree, label, resource, class_name)
            if len(matches) == 1:
                return matches[0]
            if len(matches) > 1:
                raise AssertionError(f"Ambiguous native UI target: {label or resource or class_name}")
            if time.monotonic() >= deadline:
                raise AssertionError(f"Native UI target not visible: {label or resource or class_name}")
            time.sleep(0.3)

    def targets(self, tree, label=None, resource=None, class_name=None):
        matches = [node for node in tree.iter("node") if self.matches(node, label, resource, class_name)]
        # RN exposes both an accessible button and its non-clickable Text child.
        # Prefer the explicitly named control, while still rejecting two named controls.
        named_controls = [node for node in matches if label is not None and node.get("content-desc") == label]
        if named_controls:
            return named_controls
        # WebView may expose a Button and its own TextView with identical text.
        # Collapse only that ancestry; unrelated or duplicate buttons remain ambiguous.
        controls = [node for node in matches if node.get("clickable") == "true"]
        nested = {child for control in controls for child in list(control.iter("node"))[1:]}
        return [node for node in matches if node not in nested]

    @staticmethod
    def bounds(node):
        return tuple(int(value) for value in re.findall(r"\d+", node.get("bounds", "")))

    def tap_node(self, node):
        assert node.get("enabled") != "false", "Native UI target is disabled"
        left, top, right, bottom = self.bounds(node)
        self.shell("input", "tap", (left + right) // 2, (top + bottom) // 2)

    def tap(self, label=None, **kwargs):
        self.tap_node(self.find(label, **kwargs))

    def type_text(self, label, text):
        if not text.isascii() or "%" in text:
            raise ValueError("ADB test input must be unambiguous ASCII fixture data")
        node = self.find(label)
        self.tap_node(node)
        self.shell("input", "text", text.replace(" ", "%s"))
        self.shell("input", "keyevent", "KEYCODE_BACK")

    def replace_text(self, label, text):
        """Replace a real focused Android EditText, without injecting app state."""
        if not text.isascii() or "%" in text:
            raise ValueError("ADB test input must be unambiguous ASCII fixture data")
        node = self.find(label)
        assert node.get("class") == "android.widget.EditText", "Replacement requires an editable field"
        identity = next(((key, node.get(key)) for key in ("content-desc", "resource-id", "hint")
                         if node.get(key)), None)
        assert identity, "Replacement requires an identifiable editable field"

        def wait_for_focus(cleared=False):
            deadline = time.monotonic() + 10
            while True:
                try:
                    tree = self.tree()
                except SnapshotUnavailable:
                    # Retry only the current read, never a tap, deletion or input.
                    if time.monotonic() >= deadline:
                        raise
                    time.sleep(0.2)
                    continue
                focused = [candidate for candidate in self.targets(tree, class_name="android.widget.EditText")
                           if candidate.get("focused") == "true"]
                assert len(focused) <= 1, "Multiple editable fields claim input focus"
                if focused:
                    current = focused[0]
                    same_field = (current.get(identity[0]) == identity[1] and
                                  current.get("package") == node.get("package"))
                    if cleared:
                        assert same_field, "Input focus moved away during text replacement"
                    if same_field:
                        value = current.get("text", "")
                        # Android accessibility can expose an empty EditText's
                        # placeholder as text as well as in the hint attribute.
                        empty = not value or bool(current.get("hint") and value == current.get("hint"))
                        if not cleared or empty:
                            return
                assert time.monotonic() < deadline, (
                    "Editable field did not clear before replacement" if cleared
                    else "Editable field did not receive input focus"
                )
                time.sleep(0.2)

        self.tap_node(node)
        wait_for_focus()
        self.shell("input", "keycombination", "KEYCODE_CTRL_LEFT", "KEYCODE_A")
        self.shell("input", "keyevent", "KEYCODE_DEL")
        # RN's controlled value can still be applying the deletion after the ADB
        # command returns. Observe it before sending one replacement sequence.
        wait_for_focus(cleared=True)
        if text:
            self.shell("input", "text", text.replace(" ", "%s"))
        # A hardware text command does not guarantee the software keyboard opened.
        # Back on a closed IME would navigate the app, rather than dismiss typing.
        state = self.shell("dumpsys", "input_method")
        if re.search(r"\bmInputShown=true\b", state):
            self.shell("input", "keyevent", "KEYCODE_BACK")
        deadline = time.monotonic() + 10
        while not re.search(r"\bmInputShown=false\b", state):
            assert time.monotonic() < deadline, "Keyboard did not close after text entry"
            time.sleep(0.2)
            state = self.shell("dumpsys", "input_method")

    def scroll_to(self, label, attempts=7):
        for _ in range(attempts):
            tree = self.tree()
            matches = self.targets(tree, label)
            if len(matches) == 1:
                return matches[0]
            scroll = next((node for node in tree.iter("node") if node.get("scrollable") == "true"), None)
            if scroll is None:
                break
            left, top, right, bottom = self.bounds(scroll)
            self.shell("input", "swipe", (left + right) // 2, top + (bottom - top) * 4 // 5,
                       (left + right) // 2, top + (bottom - top) // 5, "350")
        raise AssertionError(f"Native UI target not found while scrolling: {label}")

    def absent(self, label):
        assert not any(self.matches(node, label) for node in self.tree().iter("node")), f"Unexpected native UI: {label}"

    def screenshot(self, name):
        target = self.output / f"{name}.png"
        target.write_bytes(self.run("exec-out", "screencap", "-p", binary=True))
        return str(target)

    def open(self, route):
        assert route.startswith("/") and "\n" not in route
        return self.shell("am", "start", "-W", "-a", "android.intent.action.VIEW", "-d", f"lumio://{route[1:]}", "-p", "com.lumio.app")

    def labels(self):
        return [{key: node.get(key) for key in ["text", "content-desc", "resource-id", "class", "bounds", "enabled"]}
                for node in self.tree().iter("node") if node.get("text") or node.get("content-desc")]


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("--adb", required=True)
    parser.add_argument("--serial", required=True)
    parser.add_argument("--port", type=int, required=True)
    parser.add_argument("--output", required=True)
    options = parser.parse_args()
    device = AndroidUI(options.adb, options.serial, options.port, options.output)
    print(json.dumps(device.labels(), ensure_ascii=False, indent=2))
