"""Author configured inputs using native controls; observe persisted recipes read-only."""
import json
import time
from urllib.request import Request, urlopen

from android_picker import destroy_activities, recreate_picker


def verify_inputs(device, fixture, output, passed, media, created_ids):
    title = fixture["inputsTitle"]

    def replace_photo(path, name):
        for row in media():
            if row["_id"] in created_ids:
                device.shell("content", "delete", "--uri", f"content://media/external/images/media/{row['_id']}")
        created_ids.clear()
        target = f"/sdcard/Pictures/LumioNative/{name}"
        device.run("push", path, target)
        device.shell("am", "broadcast", "-a", "android.intent.action.MEDIA_SCANNER_SCAN_FILE", "-d", f"file://{target}")
        deadline = time.monotonic() + 15
        while True:
            rows = [row for row in media() if row.get("_display_name") == name]
            if rows:
                assert len(rows) == 1
                created_ids.add(rows[0]["_id"])
                return
            assert time.monotonic() < deadline, "Input photo was not indexed"
            time.sleep(0.3)

    def pick():
        deadline = time.monotonic() + 20
        while True:
            nodes = [node for node in device.tree().iter("node") if node.get("resource-id", "").endswith(":id/icon_thumbnail")]
            if nodes:
                assert len(nodes) == 1, "Only the owned test image may be selected"
                device.tap_node(nodes[0])
                return
            assert time.monotonic() < deadline, "Photo picker did not open"
            time.sleep(0.3)

    def scroll_to(label, horizontal=False):
        # Save settings and the apply form revisit fields above the current
        # position. The shared driver's forward-only scroll cannot return there.
        # Only swipe the visible native scroller, never inject app/scroll state.
        class_name = "android.widget.HorizontalScrollView" if horizontal else "android.widget.ScrollView"
        for direction in (1, -1):
            previous = None
            for _ in range(8):
                tree = device.tree()
                matches = device.targets(tree, label)
                assert len(matches) <= 1, f"Ambiguous native input control: {label}"
                if matches:
                    return matches[0]
                scrollers = [node for node in tree.iter("node")
                             if node.get("scrollable") == "true" and node.get("class") == class_name]
                assert len(scrollers) == 1, f"Expected one visible {class_name} while finding {label}"
                scroll = scrollers[0]
                visible = tuple((node.get("text"), node.get("content-desc"), node.get("bounds"))
                                for node in scroll.iter("node"))
                if visible == previous:
                    break
                previous = visible
                left, top, right, bottom = device.bounds(scroll)
                if horizontal:
                    start, end = left + (right - left) * 4 // 5, left + (right - left) // 5
                    if direction < 0:
                        start, end = end, start
                    device.shell("input", "swipe", start, (top + bottom) // 2,
                                 end, (top + bottom) // 2, "350")
                else:
                    start, end = top + (bottom - top) * 4 // 5, top + (bottom - top) // 5
                    if direction < 0:
                        start, end = end, start
                    device.shell("input", "swipe", (left + right) // 2, start,
                                 (left + right) // 2, end, "350")
        raise AssertionError(f"Native input control not found while scrolling: {label}")

    def tap(label, horizontal=False):
        device.tap_node(scroll_to(label, horizontal))

    def fill(label, value):
        scroll_to(label)
        device.replace_text(label, value)
        # A placeholder-only field (the flow title) loses its old label once typed.
        assert device.find(value, class_name="android.widget.EditText").get("text") == value, f"Native input was not updated: {label}"

    def check_config():
        assert scroll_to("允许替换 文字").get("checked") == "false"
        assert scroll_to("允许替换 平铺水印").get("checked") == "true"
        assert scroll_to("替换项名称 平铺水印").get("text") == "YourName"
        assert scroll_to("必须填写 平铺水印").get("checked") == "true"
        assert scroll_to("允许替换 图片").get("checked") == "true"
        assert scroll_to("替换项名称 图片").get("text") == "YourLogo"
        assert scroll_to("必须填写 图片").get("checked") == "true"

    destroy_activities(device, True)
    replace_photo(fixture["inputsAuthorPath"], "lumio-inputs-author.png")
    device.open(f"/watermark/editor?kind=text&fresh={title}")
    device.find("编辑水印文字", timeout=60)
    device.replace_text("编辑水印文字", "FixedMaker")
    assert device.find("编辑水印文字").get("text") == "FixedMaker"
    device.tap("平铺")
    assert device.find("@我的ID", class_name="android.widget.EditText").get("text") == "@我的ID", "Adding a tile did not create a new editable layer"
    device.replace_text("编辑水印文字", "ExampleName")
    device.tap("图片")
    pick()
    device.find("存流程", timeout=45)
    device.tap("存流程")
    tap("允许替换 文字")
    fill("替换项名称 平铺水印", "YourName")
    tap("必须填写 平铺水印")
    tap("允许替换 图片")
    fill("替换项名称 图片", "YourLogo")
    tap("必须填写 图片")
    check_config()
    device.screenshot("inputs-01-configured")
    device.tap("关闭存为流程")

    # The configuration has never been saved remotely. Only the picker snapshot
    # can retain it when the entire process is destroyed and selection is cancelled.
    device.run("logcat", "-b", "events", "-c")
    # The empty-canvas shortcut disappears as soon as a layer exists.
    tap("画布", horizontal=True)
    device.tap("更换目标图")
    device.find(resource="com.google.android.providers.media.module:id/icon_thumbnail")
    old_pid = recreate_picker(device, output, "inputs-editor-cancel", kill_process=True, cancel=True)
    device.find("存流程", timeout=45)
    assert device.shell("pidof", "com.lumio.app") != old_pid
    device.tap("存流程")
    check_config()
    device.screenshot("inputs-02-recovered-settings")
    passed("Native unsaved fixed/signature/LOGO settings survive picker cancellation after real process destruction")
    # Reopen to reset panel scroll before filling the title at its top.
    device.tap("关闭存为流程")
    device.tap("存流程")
    fill("流程名称（如：斜纹平铺·防盗款）", title)
    tap("保存流程")
    device.find("已保存到云端 · 第 1 版", timeout=45)
    headers = {"Authorization": f"Bearer {fixture['observerToken']}"}
    with urlopen(Request(f"{fixture['apiBase']}/me/watermark/drafts", headers=headers), timeout=10) as response:
        matches = [row for row in json.load(response)["items"] if row["title"] == title]
    assert len(matches) == 1
    draft_id = matches[0]["id"]
    with urlopen(Request(f"{fixture['apiBase']}/me/watermark/drafts/{draft_id}", headers=headers), timeout=10) as response:
        recipe = json.load(response)["recipe"]
    layers = recipe["doc"]["layers"]
    assert len(layers) == 4, "The saved flow must contain a replaceable base plus the three authored layers"
    base, fixed, tiled, logo = layers
    assert base["content"] == {"kind": "image", "assetSlotId": "base"}, "The replaceable base must not retain an author image"
    assert fixed["content"]["kind"] == "text" and fixed["content"]["text"] == "FixedMaker"
    assert not fixed["content"].get("textSlotId"), "The fixed author signature became replaceable"
    slots = [slot for slot in recipe["slots"] if slot["kind"] != "baseImage"]
    assert [(slot["kind"], slot["label"], slot["required"], slot.get("default")) for slot in slots] == [("text", "YourName", True, None), ("logoImage", "YourLogo", True, None)]
    assert tiled["content"]["kind"] == "tile"
    assert tiled["content"]["unit"]["text"] == "ExampleName"
    assert tiled["content"]["unit"]["textSlotId"] == slots[0]["id"]
    assert logo["content"]["kind"] == "image"
    assert logo["content"]["assetSlotId"] == slots[1]["id"]
    assert logo["content"]["assetRef"].startswith("wm-asset:"), "The author logo was not uploaded to private cloud storage"
    (output / "native-inputs-recipe.json").write_text(json.dumps(recipe, ensure_ascii=False, indent=2))
    device.shell("am", "force-stop", "com.lumio.app")
    device.open(f"/watermark/editor?draftId={draft_id}")
    device.find("存流程", timeout=45)
    device.tap("存流程")
    check_config()
    device.tap("关闭存为流程")
    passed("Native save and cold reopen retain fixed author content and named required inputs in the real database")

    destroy_activities(device, True)
    replace_photo(fixture["inputsBasePath"], "lumio-inputs-base.png")
    device.open(f"/watermark/apply?draftId={draft_id}")
    device.tap("选择套用图片")
    pick()
    device.find("更换套用图片", timeout=45)
    assert scroll_to("导出高清成品").get("enabled") == "false"
    # Reset the screen scroll without changing its actual form state.
    fill("YourName", "   ")
    assert scroll_to("导出高清成品").get("enabled") == "false"
    fill("YourName", "NativeOwner")
    assert scroll_to("导出高清成品").get("enabled") == "false", "A missing required logo must still block export"
    replace_photo(fixture["inputsBuyerPath"], "lumio-inputs-buyer.png")
    device.run("logcat", "-b", "events", "-c")
    tap("选择YourLogo")
    device.find(resource="com.google.android.providers.media.module:id/icon_thumbnail")
    old_pid = recreate_picker(device, output, "inputs-buyer-logo", kill_process=True)
    device.find("更换套用图片", timeout=45)
    assert device.shell("pidof", "com.lumio.app") != old_pid
    assert scroll_to("YourName").get("text") == "NativeOwner"
    assert scroll_to("导出高清成品").get("enabled") == "true"
    # Both other requirements are now satisfied. This independently proves that
    # whitespace is rejected, rather than passing because the logo is also absent.
    fill("YourName", "   ")
    assert scroll_to("导出高清成品").get("enabled") == "false", "Whitespace alone must not satisfy the required text input"
    fill("YourName", "NativeOwner")
    assert scroll_to("导出高清成品").get("enabled") == "true"
    device.screenshot("inputs-03-apply-recovered")
    passed("Native required fields reject blanks; base and entered text survive process destruction while choosing the replacement logo")
    tap("导出高清成品")
    device.find(f"查看「{title}」成品", timeout=45)
    before_save_ids = {row["_id"] for row in media()}
    tap(f"保存「{title}」到相册")
    device.find("已保存到系统相册", timeout=45)
    new = [row for row in media() if row["_id"] not in before_save_ids]
    assert len(new) == 1
    row = new[0]
    created_ids.add(row["_id"])
    assert row["mime_type"] == "image/png"
    assert (row["width"], row["height"]) == ("160", "240")
    device.run("pull", row["_data"], str(output / "inputs-worker-result.png"))
    device.screenshot("inputs-04-result")
    passed("Native configured flow creates a real Worker result and one PNG in the system gallery")
