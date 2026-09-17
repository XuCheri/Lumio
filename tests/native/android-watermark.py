"""Run the real Android image-to-gallery journey on a disposable Lumio emulator."""

import argparse
import json
import re
import sys
import time
from pathlib import Path

from android_ui import AndroidUI
from android_paint import verify_paint
from android_inputs import verify_inputs
from android_profile import verify_profile, verify_other_profile
from android_product_trial import verify_product_trial, verify_other_product_trial
from android_picker import destroy_activities, recreate_picker


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--adb", required=True)
    parser.add_argument("--serial", required=True)
    parser.add_argument("--port", type=int, required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--fixture", required=True)
    parser.add_argument("--paint-only", action="store_true")
    parser.add_argument("--inputs-only", action="store_true")
    parser.add_argument("--profile-only", action="store_true")
    parser.add_argument("--product-trial-only", action="store_true")
    args = parser.parse_args()
    assert sum((args.paint_only, args.inputs_only, args.profile_only, args.product_trial_only)) <= 1, "Choose only one targeted journey"
    output = Path(args.output)
    fixture = json.loads(Path(args.fixture).read_text())
    device = AndroidUI(args.adb, args.serial, args.port, output)
    checks = []
    created_media_ids = set()
    previous_activity_setting = device.shell("settings", "get", "global", "always_finish_activities")
    previous_development_setting = device.shell("settings", "get", "global", "development_settings_enabled")
    debug_preferences = "shared_prefs/com.lumio.app_preferences.xml"
    configured_debug_host = False

    def passed(name):
        checks.append(name)
        (output / "ui-checks.json").write_text(json.dumps(checks, ensure_ascii=False, indent=2))
        print("PASS:", name, flush=True)

    def login(account):
        device.type_text("请输入手机号", account["phone"])
        device.type_text("请输入密码", account["password"])
        device.tap("同意用户协议和隐私政策")
        device.tap("登录")

    def media():
        text = device.shell("content", "query", "--uri", "content://media/external/images/media",
                            "--projection", "_id:_display_name:_data:mime_type:width:height")
        rows = []
        for line in text.splitlines():
            if not line.startswith("Row:"):
                continue
            values = dict(re.findall(r"(?:^|, )([a-z_]+)=([^,]*)", line.split(" ", 2)[2]))
            rows.append(values)
        return rows

    try:
        # These changes apply only after AndroidUI verifies our dedicated AVD name.
        device.run("logcat", "-b", "crash", "-c")
        device.shell("pm", "clear", "com.lumio.app")
        # Configure RN's supported debug-server preference before its first
        # launch. All bundle/HMR/reload traffic then uses our adb reverse tunnel.
        # pm clear above guarantees this is a fresh test app; never overwrite
        # existing preferences or modify the emulator's protected system props.
        device.shell("run-as", "com.lumio.app", "mkdir", "-p", "shared_prefs")
        preference_xml = '<map><string name="debug_http_host">127.0.0.1:8081</string></map>'
        device.shell("run-as", "com.lumio.app", "sh", "-c",
                     f"test ! -e {debug_preferences} && printf '%s' '{preference_xml}' > {debug_preferences}")
        configured_debug_host = True
        assert device.shell("run-as", "com.lumio.app", "cat", debug_preferences) == preference_xml
        destroy_activities(device, not (args.paint_only or args.inputs_only or args.profile_only or args.product_trial_only))
        # Reanimated checks TRANSITION_ANIMATION_SCALE for reduced motion. Setting it
        # to 0 shows a debug LogBox over the editor toolbar. Use ordinary animation
        # settings and wait for actual UI states, without suppressing runtime warnings.
        for name in ["window_animation_scale", "transition_animation_scale", "animator_duration_scale"]:
            device.shell("settings", "put", "global", name, "1")
        device.shell("input", "keyevent", "KEYCODE_WAKEUP")
        device.shell("wm", "dismiss-keyguard")
        device.shell("mkdir", "-p", "/sdcard/Pictures/LumioNative")
        if args.product_trial_only:
            device.open("/watermark/products")
            device.find("请输入手机号", timeout=60)
            login(fixture["a"])
            verify_product_trial(device, fixture, output, passed, media, created_media_ids)
            device.open("/profile")
            device.tap_node(device.scroll_to("退出登录"))
            device.find("登录 / 注册")
            device.open("/watermark/products")
            device.find("请输入手机号")
            login(fixture["b"])
            verify_other_product_trial(device, fixture, output, passed)
            return
        if args.profile_only:
            device.open(f"/watermark/apply?draftId={fixture['draftId']}")
            device.find("请输入手机号", timeout=60)
            login(fixture["a"])
            device.find("选择套用图片")
            device.open("/profile/edit")
            verify_profile(device, fixture, output, passed, media, created_media_ids)
            device.open("/profile")
            device.tap_node(device.scroll_to("退出登录"))
            device.find("登录 / 注册")
            device.open("/watermark/renders")
            device.find("请输入手机号")
            login(fixture["b"])
            device.find("还没有出图任务")
            verify_other_profile(device, passed)
            return
        if args.paint_only or args.inputs_only:
            device.open(f"/watermark/apply?draftId={fixture['draftId']}")
            device.find("请输入手机号", timeout=60)
            login(fixture["a"])
            device.find("选择套用图片")
            if args.inputs_only:
                verify_inputs(device, fixture, output, passed, media, created_media_ids)
            else:
                verify_paint(device, fixture, output, passed, media, created_media_ids)
            return
        input_name = f"lumio-native-{fixture['draftId']}.jpg"
        device_path = f"/sdcard/Pictures/LumioNative/{input_name}"
        device.run("push", fixture["inputPath"], device_path)
        device.shell("am", "broadcast", "-a", "android.intent.action.MEDIA_SCANNER_SCAN_FILE", "-d", f"file://{device_path}")
        deadline = time.monotonic() + 15
        while True:
            before = media()
            input_rows = [row for row in before if row.get("_display_name") == input_name]
            if input_rows:
                created_media_ids.update(row["_id"] for row in input_rows)
                break
            assert time.monotonic() < deadline, "Selected input is absent from MediaStore"
            time.sleep(0.3)
        before_ids = {row["_id"] for row in before}

        device.open(f"/watermark/apply?draftId={fixture['draftId']}")
        device.find("请输入手机号", timeout=60)
        login(fixture["a"])
        device.find("选择套用图片")
        passed("Protected deep link requires a real login and resumes the chosen private draft")
        device.screenshot("01-apply-before-selection")

        device.tap("选择套用图片")
        # Opening the OS picker and cancelling must leave the app ready for another choice.
        deadline = time.monotonic() + 20
        while True:
            tree = device.tree()
            packages = {node.get("package", "") for node in tree.iter("node")}
            if any("photopicker" in p or "providers.media" in p or "documentsui" in p for p in packages):
                break
            assert time.monotonic() < deadline, "System image picker did not open"
            time.sleep(0.3)
        device.screenshot("02-system-picker")
        device.shell("input", "keyevent", "KEYCODE_BACK")
        device.find("选择套用图片")
        assert device.find("导出高清成品").get("enabled") == "false", "Cancelling selection must not enable export"
        passed("System photo picker cancellation preserves a usable form without enabling export")

        # Exercise the documented Android Activity-destruction path, not just a normal result callback.
        device.run("logcat", "-b", "events", "-c")
        device.tap("选择套用图片")
        # Exactly one fixture photo must be available; never silently select an arbitrary item.
        deadline = time.monotonic() + 20
        while True:
            tree = device.tree()
            thumbnails = [node for node in tree.iter("node") if
                          node.get("resource-id", "").endswith(":id/icon_thumbnail")]
            if thumbnails:
                assert len(thumbnails) == 1, "The disposable picker must contain exactly one input photo"
                recreate_picker(device, output, "picker-activity")
                break
            assert time.monotonic() < deadline, "Photo picker thumbnail not found; inspect last-window.xml"
            time.sleep(0.3)
        device.find("更换套用图片", timeout=30)
        passed("Android restores the selected image after the originating Activity is destroyed")
        device.find("待处理图片：2560×1707 像素。提交后可在「我的云端出图」查看结果并保存成品。")
        device.screenshot("03-normalized-selection")
        device.tap_node(device.scroll_to("导出高清成品"))
        device.find("我的云端出图", timeout=30)
        device.find(f"查看「{fixture['title']}」成品", timeout=45)
        passed("A 3000 by 2000 JPEG is normalized and uploaded by the app; the real Worker completes its job")
        device.screenshot("04-completed-job")

        device.tap(f"查看「{fixture['title']}」成品")
        device.find(f"成品预览 · {fixture['title']}")
        device.find(f"「{fixture['title']}」成品预览")
        device.screenshot("05-private-preview")
        device.tap_node(device.scroll_to("关闭成品预览"))
        passed("Private render preview is displayed in the native app")

        device.tap_node(device.scroll_to(f"保存「{fixture['title']}」到相册"))
        device.find("已保存到系统相册", timeout=30)
        new_rows = [row for row in media() if row["_id"] not in before_ids]
        created_media_ids.update(row["_id"] for row in new_rows)
        assert len(new_rows) == 1, f"Expected exactly one newly saved gallery image, found {len(new_rows)}"
        saved = new_rows[0]
        assert saved["mime_type"] == "image/png"
        assert (saved["width"], saved["height"]) == ("2560", "1707")
        assert saved["_data"].startswith("/storage/emulated/0/")
        device.run("pull", saved["_data"], str(output / "saved-result.png"))
        (output / "media-store.json").write_text(json.dumps(saved, indent=2))
        device.screenshot("06-saved-to-gallery")
        passed("Native save creates one real PNG in the Android system gallery")

        device.tap_node(device.scroll_to(f"保存「{fixture['title']}」到文件或分享"))
        deadline = time.monotonic() + 20
        while True:
            tree = device.tree()
            if any("intentresolver" in node.get("package", "") for node in tree.iter("node")):
                break
            assert time.monotonic() < deadline, "Android system share sheet did not open"
            time.sleep(0.3)
        device.screenshot("07-system-share")
        device.shell("input", "keyevent", "KEYCODE_BACK")
        device.find("已关闭系统分享窗口；是否保存请以所选应用为准")
        device.absent("已保存到系统相册")
        assert len(media()) == len(before) + 1, "Cancelling share unexpectedly created another gallery image"
        passed("System share can be cancelled without claiming an extra saved file")

        device.shell("am", "force-stop", "com.lumio.app")
        device.open("/watermark/renders")
        device.find(f"查看「{fixture['title']}」成品", timeout=45)
        passed("A cold app restart restores the authenticated account and its real render history")
        verify_paint(device, fixture, output, passed, media, created_media_ids)
        verify_inputs(device, fixture, output, passed, media, created_media_ids)
        device.open("/wallet")
        device.tap("充值")
        assert device.find("充值暂未开放").get("enabled") == "false", "Android must not offer an unconfigured payment channel"
        device.screenshot("13-recharge-unavailable")
        device.shell("input", "keyevent", "KEYCODE_BACK")
        device.open("/membership")
        assert device.find("会员购买暂未开放").get("enabled") == "false", "Android must not offer an unconfigured membership purchase"
        device.find("支付宝支付暂未开放，请稍后再试。")
        device.screenshot("14-membership-unavailable")
        passed("Android recharge and membership clearly disable unavailable payment channels")
        verify_product_trial(device, fixture, output, passed, media, created_media_ids)
        verify_profile(device, fixture, output, passed, media, created_media_ids)
        device.open("/profile")
        device.tap_node(device.scroll_to("退出登录"))
        device.find("登录 / 注册")
        device.absent("请输入手机号")
        device.open("/watermark/renders")
        device.find("请输入手机号")
        login(fixture["b"])
        device.find("还没有出图任务")
        device.absent(fixture["title"])
        device.absent(fixture["paintTitle"])
        device.absent(fixture["inputsTitle"])
        device.open(f"/watermark/apply?draftId={fixture['draftId']}")
        device.find("流程不存在")
        device.screenshot("08-account-isolation")
        passed("A second real account cannot see the first account's history or apply its private draft")
        verify_other_profile(device, passed)
        verify_other_product_trial(device, fixture, output, passed)
    except BaseException:
        try:
            if device.last_tree is not None:
                (output / "failure-window.xml").write_bytes((output / "last-window.xml").read_bytes())
            (output / "failure-crash.txt").write_text(device.run("logcat", "-b", "crash", "-d"), encoding="utf-8")
            device.screenshot("failure")
            (output / "failure-logcat.txt").write_text(device.run("logcat", "-d", "-t", "600"), encoding="utf-8")
        except Exception as diagnostic_error:
            (output / "diagnostic-error.txt").write_text(str(diagnostic_error), encoding="utf-8")
        raise
    finally:
        original_error = sys.exc_info()[1]
        cleanup_errors = []

        def cleanup(action):
            try:
                action()
            except Exception as error:
                cleanup_errors.append(str(error))

        cleanup(lambda: destroy_activities(device, previous_activity_setting == "1"))
        if previous_activity_setting == "null" and not cleanup_errors:
            cleanup(lambda: device.shell("settings", "delete", "global", "always_finish_activities"))
        if previous_development_setting == "null":
            cleanup(lambda: device.shell("settings", "delete", "global", "development_settings_enabled"))
        else:
            cleanup(lambda: device.shell("settings", "put", "global", "development_settings_enabled", previous_development_setting))
        cleanup(lambda: device.shell("am", "force-stop", "com.lumio.app"))
        if configured_debug_host:
            cleanup(lambda: device.shell("run-as", "com.lumio.app", "rm", "-f", debug_preferences))
        for media_id in created_media_ids:
            assert media_id.isdigit()
            cleanup(lambda media_id=media_id: device.shell("content", "delete", "--uri", f"content://media/external/images/media/{media_id}"))
        if cleanup_errors:
            (output / "cleanup-errors.json").write_text(json.dumps(cleanup_errors, ensure_ascii=False, indent=2))
            if original_error is None:
                raise RuntimeError("Android cleanup failed; inspect cleanup-errors.json")


if __name__ == "__main__":
    main()
