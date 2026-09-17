"""Verify a real Android picker survives Activity or process destruction."""
import re
import time


def picker_accepts_input(state):
    # WindowManager's mCurrentFocus is only a request. InputDispatcher may still
    # reject touches until the new surface is visible and Recents releases it.
    focused = re.search(r"FocusedWindows:\s*\n\s*displayId=0, name='[^'\n]*PhotoPickerActivity'", state)
    consumers = [line for line in state.splitlines()
                 if "name=recents_animation_input_consumer," in line and "inputConfig=" in line]
    return bool(focused and all("NOT_VISIBLE" in line for line in consumers))


def destroy_activities(device, enabled):
    # Settings calls ActivityManager.setAlwaysFinish; writing the stored value alone does not.
    device.shell("settings", "put", "global", "development_settings_enabled", "1")
    device.shell("am", "start", "-W", "-a", "android.settings.APPLICATION_DEVELOPMENT_SETTINGS",
                 "--es", ":settings:fragment_args_key", "immediately_destroy_activities")
    device.find("Don’t keep activities")
    if (device.shell("settings", "get", "global", "always_finish_activities") == "1") != enabled:
        device.tap("Don’t keep activities")
    deadline = time.monotonic() + 10
    while (device.shell("settings", "get", "global", "always_finish_activities") == "1") != enabled:
        assert time.monotonic() < deadline, "Don't keep activities did not change"
        time.sleep(0.2)


def latest_activity_destroyed(events, pid):
    """Old Activity instances and other processes cannot prove this one is gone."""
    lifecycle = re.findall(
        rf"^\S+\s+\S+\s+{re.escape(pid)}\s+\d+\s+\S+\s+"
        r"wm_on_(create|destroy)_called:.*com\.lumio\.app\.MainActivity",
        events, re.MULTILINE,
    )
    return bool(lifecycle and lifecycle[-1] == "destroy")


def background_destroyed_activity(device, output, name):
    """Require actual Activity destruction while retaining the process."""
    pid = device.shell("pidof", "com.lumio.app")
    assert pid.strip().isdigit(), "Expected one running Lumio process"
    device.shell("input", "keyevent", "KEYCODE_HOME")
    deadline = time.monotonic() + 15
    while True:
        events = device.run("logcat", "-b", "events", "-d")
        (output / f"{name}-events.log").write_text(events, encoding="utf-8")
        if latest_activity_destroyed(events, pid):
            break
        assert time.monotonic() < deadline, "MainActivity was not actually destroyed"
        time.sleep(0.3)
    assert device.shell("pidof", "com.lumio.app") == pid, "The app process must remain alive"
    return pid


def recreate_picker(device, output, name, kill_process=False, cancel=False, disable_destruction=True):
    """Called after opening the picker with Don't keep activities already enabled."""
    pid = background_destroyed_activity(device, output, name)
    if kill_process:
        device.shell("am", "kill", "com.lumio.app")
        deadline = time.monotonic() + 15
        while "com.lumio.app" in device.shell("ps", "-A", "-o", "NAME").splitlines():
            assert time.monotonic() < deadline, "Background Lumio process was not killed"
            time.sleep(0.3)
    if disable_destruction:
        destroy_activities(device, False)
    device.shell("input", "keyevent", "KEYCODE_APP_SWITCH")
    task = device.find("光与水", resource="com.google.android.apps.nexuslauncher:id/snapshot")
    device.screenshot(f"{name}-recents")
    device.tap_node(task)
    deadline = time.monotonic() + 20
    while True:
        thumbs = [node for node in device.tree().iter("node") if
                  node.get("resource-id", "").endswith(":id/icon_thumbnail")]
        # UIAutomator can expose the destination hierarchy while Recents still
        # owns the transition and drops touches. Wait for the real input focus;
        # do not retry a selection or mistake that dropped tap for lost app state.
        input_state = device.shell("dumpsys", "input")
        if thumbs and picker_accepts_input(input_state):
            assert len(thumbs) == 1, "The disposable picker must contain exactly one input photo"
            device.screenshot(f"{name}-restored-picker")
            if cancel:
                device.shell("input", "keyevent", "KEYCODE_BACK")
            else:
                device.tap_node(thumbs[0])
            break
        assert time.monotonic() < deadline, "Recreated photo picker did not open"
        time.sleep(0.3)
    return pid
