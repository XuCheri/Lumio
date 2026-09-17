"""Exercise real profile controls and the Android picker; HTTP is observation only."""
import json
import time
from urllib.error import HTTPError
from urllib.request import urlopen

from android_picker import destroy_activities, recreate_picker
from observer_http import NativeProfileObserver


def verify_profile(device, fixture, output, passed, media, created_ids):
    observer = NativeProfileObserver(fixture["apiBase"], fixture["a"], fixture["observerToken"])
    read_profile = observer.read_profile

    def wait_profile(predicate):
        deadline = time.monotonic() + 15
        while True:
            profile = read_profile()
            if predicate(profile):
                return profile
            assert time.monotonic() < deadline, "Saved profile was not persisted"
            time.sleep(0.3)

    def wait_editor_closed():
        deadline = time.monotonic() + 30
        while device.targets(device.tree(), "返回个人中心"):
            assert time.monotonic() < deadline, "Profile editor did not close after Save"
            time.sleep(0.3)
        device.absent("保存")
        # Recovery may rebuild a different navigation stack. Inspect the result
        # on the profile home without assuming which prior route was restored.
        device.open("/profile")
        device.find("退出登录", timeout=30)

    def scroll(label):
        for direction in (1, -1):
            previous = None
            for _ in range(8):
                tree = device.tree()
                matches = device.targets(tree, label)
                assert len(matches) <= 1, f"Ambiguous profile control: {label}"
                if matches:
                    return matches[0]
                scrollers = [node for node in tree.iter("node")
                             if node.get("scrollable") == "true"
                             and node.get("class") == "android.widget.ScrollView"]
                assert len(scrollers) == 1, f"Expected a profile scroller for {label}"
                state = tuple((node.get("text"), node.get("bounds")) for node in scrollers[0].iter("node"))
                if state == previous:
                    break
                previous = state
                left, top, right, bottom = device.bounds(scrollers[0])
                start, end = top + (bottom - top) * 4 // 5, top + (bottom - top) // 5
                if direction < 0:
                    start, end = end, start
                device.shell("input", "swipe", (left + right) // 2, start,
                             (left + right) // 2, end, "350")
        raise AssertionError(f"Profile control not visible: {label}")

    # Remove only media created by this fixture so the system picker has one choice.
    for row in media():
        if row["_id"] in created_ids:
            device.shell("content", "delete", "--uri", f"content://media/external/images/media/{row['_id']}")
    created_ids.clear()
    name = f"lumio-profile-{fixture['draftId']}.png"
    path = f"/sdcard/Pictures/LumioNative/{name}"
    device.run("push", fixture["profileAvatarPath"], path)
    device.shell("am", "broadcast", "-a", "android.intent.action.MEDIA_SCANNER_SCAN_FILE", "-d", f"file://{path}")
    deadline = time.monotonic() + 15
    while True:
        rows = [row for row in media() if row.get("_display_name") == name]
        if rows:
            assert len(rows) == 1
            created_ids.add(rows[0]["_id"])
            break
        assert time.monotonic() < deadline, "Profile photo was not indexed"
        time.sleep(0.3)

    destroy_activities(device, True)
    device.open("/profile")
    device.tap("编辑资料")
    device.find("更换头像", timeout=45)
    original = read_profile()
    assert original["avatarUrl"] is None and original["bio"] is None
    device.tap("更换头像")
    deadline = time.monotonic() + 20
    while True:
        packages = {node.get("package", "") for node in device.tree().iter("node")}
        if any("photopicker" in name or "providers.media" in name for name in packages):
            break
        assert time.monotonic() < deadline, "Profile system picker did not open"
        time.sleep(0.3)
    device.shell("input", "keyevent", "KEYCODE_BACK")
    device.find("更换头像")
    assert read_profile() == original, "Cancelling avatar selection changed the account"
    passed("Cancelling the native avatar picker preserves server profile and allows retry")

    scroll("昵称")
    device.replace_text("昵称", "Native profile")
    scroll("个性签名")
    device.replace_text("个性签名", "Native signature")
    device.tap_node(scroll("更换头像"))
    device.find(resource="com.google.android.providers.media.module:id/icon_thumbnail")
    recreate_picker(device, output, "profile-picker-process", kill_process=True)
    device.find("新头像将在保存后生效", timeout=60)
    device.find("头像预览")
    assert scroll("昵称").get("text") == "Native profile"
    assert scroll("个性签名").get("text") == "Native signature"
    assert read_profile() == original, "A staged avatar or restored form must not publish itself"
    device.screenshot("profile-01-private-preview")
    passed("Avatar selection survives process death with unsaved name and signature; preview stays private")

    device.tap("保存")
    # “编辑资料” is also this form's title; wait for the form to actually exit.
    wait_editor_closed()
    saved = wait_profile(lambda profile:
        profile["nickname"] == "Native profile"
        and profile["bio"] == "Native signature"
        and isinstance(profile["avatarUrl"], str)
        and profile["avatarUrl"].startswith("/api/profile/avatars/"))
    origin = fixture["apiBase"].removesuffix("/api")
    with urlopen(origin + saved["avatarUrl"], timeout=10) as response:
        assert response.status == 200 and response.headers.get_content_type() == "image/webp"
        assert response.headers.get("Cache-Control") == "no-store"
        (output / "profile-avatar.webp").write_bytes(response.read())
    device.screenshot("profile-02-saved")
    passed("Saving native profile publishes the actual WebP and persists nickname and signature")

    device.shell("am", "force-stop", "com.lumio.app")
    device.open("/profile")
    device.tap("编辑资料")
    device.find("更换头像", timeout=45)
    assert scroll("昵称").get("text") == saved["nickname"]
    assert scroll("个性签名").get("text") == saved["bio"]
    device.tap_node(scroll("移除头像"))
    assert read_profile()["avatarUrl"] == saved["avatarUrl"], "Avatar removal must wait for Save"
    device.tap("保存")
    wait_editor_closed()
    cleared = wait_profile(lambda profile:
        profile["avatarUrl"] is None and profile["bio"] == saved["bio"])
    try:
        urlopen(origin + saved["avatarUrl"], timeout=10).close()
        raise AssertionError("A cleared avatar remains public")
    except HTTPError as error:
        assert error.code == 404
    (output / "profile-observation.json").write_text(json.dumps({
        "saved": {key: saved[key] for key in ("nickname", "bio", "avatarUrl")},
        "cleared": {key: cleared[key] for key in ("nickname", "bio", "avatarUrl")},
    }, ensure_ascii=False, indent=2))
    passed("Cold restart restores cloud profile; saving avatar removal revokes old public access")


def verify_other_profile(device, passed):
    device.open("/profile/edit")
    device.find("更换头像", timeout=30)
    assert device.find("昵称").get("text") == "Native viewer"
    node = device.scroll_to("个性签名")
    assert node.get("text") in ("", "介绍一下自己～")
    device.absent("移除头像")
    passed("A second native account does not inherit the first account's avatar or signature")
