"""Real creator gestures and cloud replay; API access is read-only observation after UI saves."""
import json
import time
from urllib.request import Request, urlopen
from android_picker import destroy_activities, recreate_picker


def verify_paint(device, fixture, output, passed, media, created_ids):
    title = fixture["paintTitle"]

    def replace_input(path, name):
        # Only delete files created by this test; never enumerate and wipe an arbitrary gallery.
        for row in media():
            if row["_id"] in created_ids:
                device.shell("content", "delete", "--uri", f"content://media/external/images/media/{row['_id']}")
        created_ids.clear()
        target = f"/sdcard/Pictures/LumioNative/{name}"
        device.run("push", path, target)
        device.shell("am", "broadcast", "-a", "android.intent.action.MEDIA_SCANNER_SCAN_FILE", "-d", f"file://{target}")
        end = time.monotonic() + 15
        while True:
            rows = [row for row in media() if row.get("_display_name") == name]
            if rows:
                assert len(rows) == 1
                created_ids.add(rows[0]["_id"])
                return
            assert time.monotonic() < end, "Paint input was not indexed"
            time.sleep(0.3)

    def pick():
        end = time.monotonic() + 20
        while True:
            thumbs = [node for node in device.tree().iter("node") if node.get("resource-id", "").endswith(":id/icon_thumbnail")]
            if thumbs:
                assert len(thumbs) == 1, "Paint picker must contain exactly the test-owned image"
                device.tap_node(thumbs[0])
                return
            assert time.monotonic() < end, "Paint system picker did not open"
            time.sleep(0.3)

    def draw(y):
        node = device.find("水印绘制画布")
        left, top, right, bottom = device.bounds(node)
        x1, x2 = int(left + (right-left)*0.2), int(left + (right-left)*0.8)
        py = int(top + (bottom-top)*y)
        device.shell("input", "swipe", x1, py, x2, py, "800")

    def collect(name, width, height):
        device.find("已保存到系统相册", timeout=45)
        new = [row for row in media() if row["_id"] not in created_ids]
        assert len(new) == 1, "A native export must create exactly one new gallery file"
        row = new[0]
        created_ids.add(row["_id"])
        assert row["mime_type"] == "image/png"
        assert (row["width"], row["height"]) == (str(width), str(height))
        device.run("pull", row["_data"], str(output / name))
        # Editor exports use a native notification dialog; the renders list uses inline status.
        if device.targets(device.tree(), "OK"):
            device.tap("OK")
        return row

    replace_input(fixture["paintAuthorPath"], "lumio-paint-author.png")
    destroy_activities(device, True)
    # Start this independent editor scenario from a cold process. Expo Router 56
    # retains the previous navigation state when only the Activity is recreated;
    # new deep links in that state have a separate tracked regression.
    device.shell("am", "force-stop", "com.lumio.app")
    device.open(f"/watermark/editor?fresh={fixture['draftId']}")
    device.run("logcat", "-b", "events", "-c")
    device.tap("＋ 选择目标图")
    device.find(resource="com.google.android.providers.media.module:id/icon_thumbnail")
    original_pid = recreate_picker(device, output, "picker-process", kill_process=True, disable_destruction=False)
    # Toolbar and layers may exist without an input. Require the actual base
    # image, then verify its pixels in the exported PNG later in this journey.
    device.find("目标图 600×400 像素", timeout=45)
    device.find("导出图片", timeout=45)
    assert device.shell("pidof", "com.lumio.app") != original_pid, "Expected a new app process"
    passed("Editor restores its selected base image after Android destroys the app process")
    device.tap("画笔")
    device.find("完成绘制", timeout=60)
    # Closing the DOM view is a one-way event, with no async reply to a destroyed view.
    draw(0.4)
    device.tap("取消绘制")
    device.find("导出图片")
    device.absent("完成绘制")
    device.tap("画笔")
    device.find("0 / 128 步 · 模糊会应用到每次套用的新图片", timeout=60)
    device.tap("画笔颜色 #FF6B6B")
    draw(0.25)
    device.tap("模糊")
    draw(0.65)
    device.find("2 / 128 步 · 模糊会应用到每次套用的新图片")
    device.tap("撤销笔画")
    device.find("1 / 128 步 · 模糊会应用到每次套用的新图片")
    device.tap("重做笔画")
    device.find("2 / 128 步 · 模糊会应用到每次套用的新图片")
    device.screenshot("09-native-painter")
    device.tap("完成绘制")
    device.find("导出图片")
    device.absent("完成绘制")
    # Keep the destruction setting enabled between the two picker scenarios, so
    # opening Settings cannot reset the edited screen before its snapshot is saved.
    device.tap("画布")
    device.run("logcat", "-b", "events", "-c")
    device.tap("更换目标图")
    device.find(resource="com.google.android.providers.media.module:id/icon_thumbnail")
    cancel_pid = recreate_picker(device, output, "picker-process-cancel", kill_process=True, cancel=True)
    device.find("目标图 600×400 像素", timeout=45)
    device.find("导出图片", timeout=45)
    assert device.shell("pidof", "com.lumio.app") != cancel_pid, "Cancellation must resume in a new process"
    device.tap("画笔")
    device.find("2 / 128 步 · 模糊会应用到每次套用的新图片", timeout=60)
    device.screenshot("09b-cancel-restored-paint")
    device.tap("取消绘制")
    device.find("导出图片")
    passed("Cancelling a replacement picker after process destruction preserves the original image and brush/blur operations")
    device.tap("导出图片")
    collect("paint-author-export.png", 600, 400)
    passed("Native creator brush and blur gestures support undo/redo and export a real local PNG")

    device.tap("存流程")
    device.type_text("流程名称（如：斜纹平铺·防盗款）", title)
    device.tap("保存流程")
    device.find("已保存到云端 · 第 1 版")
    request = Request(f"{fixture['apiBase']}/me/watermark/drafts", headers={"Authorization": f"Bearer {fixture['observerToken']}"})
    with urlopen(request, timeout=10) as response:
        matches = [d for d in json.load(response)["items"] if d["title"] == title]
    assert len(matches) == 1, "UI did not save the creator draft"
    draft_id = matches[0]["id"]
    request = Request(f"{fixture['apiBase']}/me/watermark/drafts/{draft_id}", headers={"Authorization": f"Bearer {fixture['observerToken']}"})
    with urlopen(request, timeout=10) as response:
        recipe = json.load(response)["recipe"]
    assert "data:image" not in json.dumps(recipe)
    paint = next(l["content"] for l in recipe["doc"]["layers"] if l.get("content", {}).get("kind") == "paint")
    assert [op["tool"] for op in paint["operations"]] == ["brush", "blur"]
    assert all(len(op["points"]) > 1 for op in paint["operations"])
    (output / "native-paint-recipe.json").write_text(json.dumps(recipe, ensure_ascii=False, indent=2))
    passed("The native creator saves real replayable strokes to a private cloud draft without the original image")

    replace_input(fixture["paintBuyerPath"], "lumio-paint-buyer.png")
    device.shell("am", "force-stop", "com.lumio.app")
    device.open(f"/watermark/editor?draftId={draft_id}")
    device.tap("图层")
    device.tap("绘制层")
    device.tap("画笔")
    pick()
    device.find("2 / 128 步 · 模糊会应用到每次套用的新图片", timeout=60)
    device.screenshot("10-native-paint-reopened")
    device.tap("完成绘制")
    device.find("导出图片")
    device.absent("完成绘制")
    device.tap("导出图片")
    exported = collect("paint-buyer-export.png", 400, 600)
    passed("A cold restart reloads the cloud strokes, asks for a new input and locally exports the portrait replay")
    device.shell("content", "delete", "--uri", f"content://media/external/images/media/{exported['_id']}")
    created_ids.remove(exported["_id"])

    device.open(f"/watermark/apply?draftId={draft_id}")
    device.tap("选择套用图片")
    pick()
    device.tap_node(device.scroll_to("导出高清成品"))
    device.find(f"查看「{title}」成品", timeout=45)
    device.tap_node(device.scroll_to(f"保存「{title}」到相册"))
    collect("paint-worker-result.png", 400, 600)
    device.screenshot("11-native-paint-worker")
    passed("The new native-created flow runs through the real Worker and produces another actual gallery PNG")
