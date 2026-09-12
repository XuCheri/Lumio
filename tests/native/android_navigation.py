"""Deep links must work when Android recreates an Activity in a surviving ReactHost."""
from android_picker import background_destroyed_activity, destroy_activities


def open_recreated_editor(device, fixture, output, passed):
    device.open("/watermark/renders")
    device.find("我的云端出图")
    device.run("logcat", "-b", "events", "-c")
    destroy_activities(device, True)
    pid = background_destroyed_activity(device, output, "new-link")
    device.open(f"/watermark/editor?fresh={fixture['draftId']}")
    device.find("＋ 选择目标图", timeout=40)
    assert device.shell("pidof", "com.lumio.app") == pid, "A cold restart cannot prove link recovery"
    device.screenshot("new-link-editor")
    passed("A new deep link opens its editor after Activity destruction without restarting the app process")

    # The warm Intent points at renders, but UI navigation then leaves that page.
    device.open("/watermark/renders")
    device.find("我的云端出图")
    device.tap("返回水印坊")
    device.find("WATERMARK STUDIO")
    device.run("logcat", "-b", "events", "-c")
    background_destroyed_activity(device, output, "same-link")
    device.open("/watermark/renders")
    device.find("我的云端出图")
    assert device.shell("pidof", "com.lumio.app") == pid
    device.screenshot("same-link-renders")
    passed("A new Intent for the identical URL is handled again after leaving its page")

    # Returning from Recents sends no new URL and must preserve the UI destination.
    device.tap("返回水印坊")
    device.find("WATERMARK STUDIO")
    device.run("logcat", "-b", "events", "-c")
    background_destroyed_activity(device, output, "ordinary-resume")
    device.shell("input", "keyevent", "KEYCODE_APP_SWITCH")
    device.tap_node(device.find("光与水", resource="com.google.android.apps.nexuslauncher:id/snapshot"))
    device.find("WATERMARK STUDIO")
    device.absent("刷新出图记录")
    assert device.shell("pidof", "com.lumio.app") == pid
    device.screenshot("ordinary-resume-watermark")
    passed("Ordinary Activity recreation from Recents preserves the current page without replaying an old link")

    # Enter through the actual app UI, so process recovery cannot rely on the
    # original external launch URL being the editor's current route.
    device.tap("LOGO 水印")
    device.find("＋ 选择目标图")
