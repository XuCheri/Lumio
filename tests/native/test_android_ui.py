"""Snapshot availability may be retried; actions and crash dialogs must not be."""
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch
import xml.etree.ElementTree as ET

from android_ui import AndroidUI, SnapshotUnavailable
from android_picker import picker_accepts_input, destroy_activities


class AndroidPickerInputTests(unittest.TestCase):
    def test_an_unset_destruction_setting_is_already_disabled(self):
        device = Mock()
        device.shell.return_value = "null"
        destroy_activities(device, False)
        device.tap.assert_not_called()

    def test_waiting_for_a_setting_change_never_repeats_the_toggle(self):
        device = Mock()
        values = iter(["0", "0", "1"])
        device.shell.side_effect = lambda *args: next(values) if args[:2] == ("settings", "get") else ""
        with patch("android_picker.time.sleep"):
            destroy_activities(device, True)
        device.tap.assert_called_once_with("Don’t keep activities")

    def test_focus_request_without_delivered_input_focus_is_not_ready(self):
        state = """FocusedApplications:
    displayId=0, name='ActivityRecord{PhotoPickerActivity}'
  FocusedWindows: <none>
  FocusRequests:
    displayId=0, name='123 package/PhotoPickerActivity' result='NOT_VISIBLE'
"""
        self.assertFalse(picker_accepts_input(state))

    def test_recents_must_release_touches_before_selection(self):
        state = """FocusedWindows:
    displayId=0, name='123 package/PhotoPickerActivity'
  7: name=recents_animation_input_consumer, id=1, inputConfig=TRUSTED_OVERLAY
"""
        self.assertFalse(picker_accepts_input(state))
        self.assertTrue(picker_accepts_input(state.replace(
            'inputConfig=TRUSTED_OVERLAY', 'inputConfig=NOT_VISIBLE | TRUSTED_OVERLAY')))

    def test_only_the_picker_can_receive_the_selection(self):
        state = "FocusedWindows:\n    displayId=0, name='123 package/PhotoPickerActivity'\n"
        self.assertTrue(picker_accepts_input(state))
        self.assertFalse(picker_accepts_input(state.replace('PhotoPickerActivity', 'NexusLauncherActivity')))


class AndroidUISnapshotTests(unittest.TestCase):
    def driver(self):
        driver = AndroidUI.__new__(AndroidUI)
        driver.last_tree = None
        return driver

    def test_find_uses_its_deadline_for_a_transient_missing_snapshot(self):
        driver = self.driver()
        node = ET.fromstring('<hierarchy><node text="done" bounds="[0,0][20,20]" /></hierarchy>')
        driver.tree = Mock(side_effect=[SnapshotUnavailable("not ready"), node])
        with patch("android_ui.time.sleep"):
            self.assertEqual(driver.find("done").get("text"), "done")
        self.assertEqual(driver.tree.call_count, 2)

    def test_no_snapshot_at_deadline_is_a_failure(self):
        driver = self.driver()
        driver.tree = Mock(side_effect=SnapshotUnavailable("not ready"))
        with self.assertRaises(SnapshotUnavailable):
            driver.find("done", timeout=0)
        self.assertEqual(driver.tree.call_count, 1)

    def test_missing_dump_is_not_replaced_by_last_tree_and_crashes_fail_immediately(self):
        with tempfile.TemporaryDirectory() as directory:
            driver = self.driver()
            driver.output = Path(directory)
            driver.last_tree = ET.fromstring('<hierarchy><node text="old" /></hierarchy>')
            driver.shell = Mock(side_effect=["", "ERROR: could not get idle state", RuntimeError(
                "ADB shell failed (1): cat: /sdcard/lumio-native-window.xml: No such file or directory"
            )] * 2)
            with patch("android_ui.time.sleep"), self.assertRaises(SnapshotUnavailable):
                driver.tree()
            self.assertEqual(driver.shell.call_count, 6)
            driver.tree = Mock(side_effect=AssertionError("Android crash or ANR dialog"))
            with self.assertRaisesRegex(AssertionError, "crash or ANR"):
                driver.find("done")
            self.assertEqual(driver.tree.call_count, 1)


class AndroidUITextReplacementTests(unittest.TestCase):
    def field(self, text="old", focused=True, label="YourName", hint="请输入YourName"):
        return ET.Element("node", {
            "class": "android.widget.EditText", "package": "com.lumio.app",
            "text": text, "content-desc": label, "hint": hint,
            "focused": str(focused).lower(), "enabled": "true",
            "bounds": "[10,100][500,200]",
        })

    def hierarchy(self, *fields):
        root = ET.Element("hierarchy")
        root.extend(fields)
        return root

    def driver(self, snapshots, original=None):
        driver = AndroidUI.__new__(AndroidUI)
        driver.find = Mock(return_value=original if original is not None else self.field(focused=False))
        driver.tree = Mock(side_effect=snapshots)
        driver.shell = Mock(return_value="mInputShown=false")
        return driver

    def mutations(self, driver, command):
        return [call.args for call in driver.shell.call_args_list if call.args[:len(command)] == command]

    def test_focus_and_delayed_controlled_clear_are_observed_before_one_input(self):
        driver = self.driver([
            self.hierarchy(self.field(focused=False), self.field(label="OtherField")),
            self.hierarchy(self.field()),
            self.hierarchy(self.field()),  # DEL returned, but RN still exposes its old value.
            self.hierarchy(self.field(text="请输入YourName")),
        ])
        reads_at_mutation = []

        def shell(*args):
            if args[0] == "input":
                reads_at_mutation.append((args[:2], driver.tree.call_count))
            return "mInputShown=false"

        driver.shell.side_effect = shell
        with patch("android_ui.time.sleep"):
            driver.replace_text("YourName", "New value")
        self.assertEqual(reads_at_mutation, [
            (("input", "tap"), 0),
            (("input", "keycombination"), 2),
            (("input", "keyevent"), 2),
            (("input", "text"), 4),
        ])
        self.assertEqual(self.mutations(driver, ("input", "keyevent")), [("input", "keyevent", "KEYCODE_DEL")])
        self.assertEqual(self.mutations(driver, ("input", "text")), [("input", "text", "New%svalue")])

    def test_placeholder_only_title_keeps_its_identity_after_clear_and_keyboard_movement(self):
        title_hint = "流程名称（如：斜纹平铺·防盗款）"
        original = self.field("OldTitle", False, label="", hint=title_hint)
        focused = self.field("OldTitle", label="", hint=title_hint)
        empty = self.field(title_hint, label="", hint=title_hint)
        empty.set("bounds", "[10,300][500,400]")
        driver = self.driver([self.hierarchy(focused), self.hierarchy(empty)], original)
        driver.replace_text(title_hint, "NewTitle")
        self.assertEqual(len(self.mutations(driver, ("input", "tap"))), 1)
        self.assertEqual(self.mutations(driver, ("input", "text")), [("input", "text", "NewTitle")])

    def test_clearing_to_empty_does_not_type_or_navigate_back_with_closed_keyboard(self):
        driver = self.driver([self.hierarchy(self.field()), self.hierarchy(self.field(text=""))])
        driver.replace_text("YourName", "")
        self.assertEqual(self.mutations(driver, ("input", "text")), [])
        self.assertEqual(self.mutations(driver, ("input", "keyevent")), [("input", "keyevent", "KEYCODE_DEL")])

    def test_clear_timeout_does_not_repeat_delete_or_type_into_old_content(self):
        driver = self.driver([self.hierarchy(self.field()), self.hierarchy(self.field())])
        with patch("android_ui.time.monotonic", side_effect=[0, 0, 10]), self.assertRaisesRegex(AssertionError, "did not clear"):
            driver.replace_text("YourName", "Replacement")
        self.assertEqual(self.mutations(driver, ("input", "keyevent")), [("input", "keyevent", "KEYCODE_DEL")])
        self.assertEqual(self.mutations(driver, ("input", "text")), [])

    def test_focus_timeout_does_not_delete_from_the_previous_field(self):
        driver = self.driver([self.hierarchy(self.field(focused=False), self.field(label="OtherField"))])
        with patch("android_ui.time.monotonic", side_effect=[0, 10]), self.assertRaisesRegex(AssertionError, "did not receive input focus"):
            driver.replace_text("YourName", "Replacement")
        self.assertEqual(len(self.mutations(driver, ("input", "tap"))), 1)
        self.assertEqual(self.mutations(driver, ("input", "keycombination")), [])
        self.assertEqual(self.mutations(driver, ("input", "keyevent")), [])
        self.assertEqual(self.mutations(driver, ("input", "text")), [])

    def test_focus_moving_after_delete_does_not_type_into_another_empty_field(self):
        driver = self.driver([
            self.hierarchy(self.field()),
            self.hierarchy(self.field(focused=False), self.field(text="", label="OtherField")),
        ])
        with self.assertRaisesRegex(AssertionError, "focus moved away"):
            driver.replace_text("YourName", "Replacement")
        self.assertEqual(self.mutations(driver, ("input", "keyevent")), [("input", "keyevent", "KEYCODE_DEL")])
        self.assertEqual(self.mutations(driver, ("input", "text")), [])

    def test_missing_snapshot_during_clear_only_retries_the_observation(self):
        driver = self.driver([
            self.hierarchy(self.field()),
            SnapshotUnavailable("not ready"),
            self.hierarchy(self.field(text="")),
        ])
        with patch("android_ui.time.sleep"):
            driver.replace_text("YourName", "Replacement")
        self.assertEqual(driver.tree.call_count, 3)
        self.assertEqual(self.mutations(driver, ("input", "keyevent")), [("input", "keyevent", "KEYCODE_DEL")])
        self.assertEqual(self.mutations(driver, ("input", "text")), [("input", "text", "Replacement")])

    def test_ambiguous_focus_fails_without_mutating_either_field(self):
        driver = self.driver([self.hierarchy(self.field(), self.field(label="OtherField"))])
        with self.assertRaisesRegex(AssertionError, "Multiple editable fields"):
            driver.replace_text("YourName", "Replacement")
        self.assertEqual(self.mutations(driver, ("input", "keycombination")), [])
        self.assertEqual(self.mutations(driver, ("input", "text")), [])

    def test_non_editable_or_unidentifiable_targets_are_not_tapped(self):
        node = self.field()
        node.set("class", "android.widget.TextView")
        driver = self.driver([], node)
        with self.assertRaisesRegex(AssertionError, "editable"):
            driver.replace_text("YourName", "Replacement")
        driver.shell.assert_not_called()
        node.set("class", "android.widget.EditText")
        node.set("content-desc", "")
        node.set("hint", "")
        with self.assertRaisesRegex(AssertionError, "identifiable"):
            driver.replace_text("old", "Replacement")
        driver.shell.assert_not_called()


if __name__ == "__main__":
    unittest.main()
