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


if __name__ == "__main__":
    unittest.main()
