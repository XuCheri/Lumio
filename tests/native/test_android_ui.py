"""Snapshot availability may be retried; actions and crash dialogs must not be."""
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch
import xml.etree.ElementTree as ET

from android_ui import AndroidUI, SnapshotUnavailable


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
