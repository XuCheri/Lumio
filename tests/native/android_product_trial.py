"""Author-only fixed product version trial through actual Android controls."""
import json
import time
from urllib.parse import urlencode

from android_picker import destroy_activities, recreate_picker


def _scroll(device, label):
    # Product selection and the input form can revisit controls above the current
    # position. Observe native scrolling; never write React or storage state.
    for direction in (1, -1):
        previous = None
        for _ in range(8):
            tree = device.tree()
            matches = device.targets(tree, label)
            assert len(matches) <= 1, f"Ambiguous product trial control: {label}"
            if matches:
                return matches[0]
            scrollers = [node for node in tree.iter("node")
                         if node.get("scrollable") == "true"
                         and node.get("class") == "android.widget.ScrollView"]
            if not scrollers:
                break
            assert len(scrollers) == 1, f"Expected one product trial scroller for {label}"
            scroll = scrollers[0]
            visible = tuple((node.get("text"), node.get("content-desc"), node.get("bounds"))
                            for node in scroll.iter("node"))
            if visible == previous:
                break
            previous = visible
            left, top, right, bottom = device.bounds(scroll)
            start, end = top + (bottom - top) * 4 // 5, top + (bottom - top) // 5
            if direction < 0:
                start, end = end, start
            device.shell("input", "swipe", (left + right) // 2, start,
                         (left + right) // 2, end, "350")
    raise AssertionError(f"Product trial control not visible: {label}")


def _replace_photo(device, path, name, media, created_ids):
    # Only remove this journey's indexed media. Other emulator photos are never
    # silently selected or deleted; the picker assertion below will reject them.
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
            assert len(rows) == 1, "Expected one indexed product trial input"
            created_ids.add(rows[0]["_id"])
            return
        assert time.monotonic() < deadline, "Product trial photo was not indexed"
        time.sleep(0.3)


def _pick(device):
    deadline = time.monotonic() + 20
    while True:
        nodes = [node for node in device.tree().iter("node")
                 if node.get("resource-id", "").endswith(":id/icon_thumbnail")]
        if nodes:
            assert len(nodes) == 1, "Only the owned product trial photo may be selected"
            device.tap_node(nodes[0])
            return
        assert time.monotonic() < deadline, "Product trial system picker did not open"
        time.sleep(0.3)


def verify_product_trial(device, fixture, output, passed, media, created_ids):
    trial = fixture["productTrial"]
    destroy_activities(device, True)
    device.open("/watermark/products")
    device.find(f"查看商品：{trial['title']}", timeout=45)
    device.tap(f"查看商品：{trial['title']}")
    device.tap_node(_scroll(device, "试运行第 1 版"))
    device.find("固定商品第 1 版 · 来源草稿第 1 版", timeout=30)
    device.screenshot("product-trial-01-fixed-version")
    passed("The logged-in author selects product version 1 through the native product list while its draft is already version 2")

    _replace_photo(device, fixture["inputsBasePath"], "lumio-product-trial-base.png", media, created_ids)
    device.tap_node(_scroll(device, "选择底图"))
    _pick(device)
    device.find("更换底图", timeout=30)
    device.tap_node(_scroll(device, "提交试运行"))
    _scroll(device, f"请填写{trial['textLabel']}")
    _scroll(device, trial["textLabel"])
    device.replace_text(trial["textLabel"], trial["replacementText"])
    assert _scroll(device, trial["textLabel"]).get("text") == trial["replacementText"]
    device.tap_node(_scroll(device, "提交试运行"))
    _scroll(device, f"请填写{trial['logoLabel']}")
    _replace_photo(device, fixture["inputsBuyerPath"], "lumio-product-trial-logo.png", media, created_ids)
    device.run("logcat", "-b", "events", "-c")
    device.tap_node(_scroll(device, f"替换 LOGO：{trial['logoLabel']}"))
    device.find(resource="com.google.android.providers.media.module:id/icon_thumbnail")
    old_pid = recreate_picker(device, output, "product-trial-logo", kill_process=True)
    device.find("固定商品第 1 版 · 来源草稿第 1 版", timeout=45)
    _scroll(device, f"移除 LOGO：{trial['logoLabel']}")
    _scroll(device, "更换底图")
    new_pid = device.shell("pidof", "com.lumio.app")
    assert new_pid.isdigit() and new_pid != old_pid, "Product trial did not restart in a new process"
    assert _scroll(device, trial["textLabel"]).get("text") == trial["replacementText"], "Product text was lost after picker process destruction"
    assert _scroll(device, "提交试运行").get("enabled") == "true"
    device.screenshot("product-trial-02-native-inputs")
    passed("Native fixed product/base/text inputs survive real process destruction while the Android picker returns the replacement LOGO")

    device.tap_node(_scroll(device, "提交试运行"))
    title = trial["versionTitle"]
    device.find(f"查看「{title}」成品", timeout=60)
    before_ids = {row["_id"] for row in media()}
    device.tap_node(_scroll(device, f"保存「{title}」到相册"))
    device.find("已保存到系统相册", timeout=45)
    rows = [row for row in media() if row["_id"] not in before_ids]
    created_ids.update(row["_id"] for row in rows)
    assert len(rows) == 1, "Product trial must save exactly one real gallery image"
    saved = rows[0]
    assert saved["mime_type"] == "image/png"
    assert (saved["width"], saved["height"]) == ("160", "240")
    assert saved["_data"].startswith("/storage/emulated/0/")
    device.run("pull", saved["_data"], str(output / "product-trial-result.png"))
    (output / "product-trial-media-store.json").write_text(json.dumps(saved, indent=2))
    device.screenshot("product-trial-03-gallery-result")
    passed("The product trial completes a real Worker task and saves its actual PNG through the Android gallery UI")


def verify_other_product_trial(device, fixture, output, passed):
    trial = fixture["productTrial"]
    device.open("/watermark/products")
    device.find("暂无商品版本", timeout=30)
    device.absent(f"查看商品：{trial['title']}")
    query = urlencode({"productId": trial["productId"], "versionId": trial["versionId"]})
    device.open(f"/watermark/product-apply?{query}")
    device.find("无法加载商品版本，请返回列表或重试", timeout=30)
    device.absent("提交试运行")
    device.screenshot("product-trial-04-account-isolation")
    passed("A second real account sees no previous author products and cannot reopen the private fixed product version")
