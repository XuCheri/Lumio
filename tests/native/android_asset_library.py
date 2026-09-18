"""Real native asset/history/rights queries on two disposable fixture accounts."""
import argparse
import json
import sys
import time
from pathlib import Path
from urllib.parse import urlencode

from android_ui import AndroidUI, SnapshotUnavailable


def scroll(device, label, direction=1, resource=None, attempts=65):
    """Select a real visible card/control; leave the horizontal filters alone."""
    previous = None
    for _ in range(attempts):
        try:
            tree = device.tree()
        except SnapshotUnavailable:
            time.sleep(0.3)
            continue
        matches = device.targets(tree, label)
        if resource:
            # React Native can flatten a testID View and its named buttons into
            # siblings in the accessibility tree. Match the visible control by
            # its actual card bounds, without accepting another version's button.
            scopes = device.targets(tree, resource=resource)
            assert len(scopes) <= 1, f"Ambiguous asset library card: {resource}"
            def inside_card(node):
                left, top, right, bottom = device.bounds(node)
                x, y = (left + right) // 2, (top + bottom) // 2
                return any(l <= x < r and t <= y < b for l, t, r, b
                           in (device.bounds(scope) for scope in scopes))
            matches = [match for match in matches if inside_card(match)]
        assert len(matches) <= 1, f"Ambiguous asset library control: {label} in {resource}"
        if matches:
            return matches[0]
        scrollers = [node for node in tree.iter("node") if node.get("scrollable") == "true"
                     and node.get("class") == "android.widget.ScrollView"]
        assert len(scrollers) == 1, f"Expected one vertical asset library scroller for {label}"
        state = tuple((node.get("text"), node.get("content-desc"), node.get("bounds"))
                      for node in scrollers[0].iter("node"))
        if state == previous:
            if direction < 0:
                direction, previous = 1, None
                continue
            break
        previous = state
        left, top, right, bottom = device.bounds(scrollers[0])
        start, end = top + (bottom - top) * 4 // 5, top + (bottom - top) // 5
        if direction < 0:
            start, end = end, start
        device.shell("input", "swipe", (left + right) // 2, start, (left + right) // 2, end, "350")
    raise AssertionError(f"Asset library target not found while scrolling: {label} in {resource}")


def main():
    parser = argparse.ArgumentParser()
    for name in ("adb", "serial", "port", "output", "fixture"):
        parser.add_argument(f"--{name}", required=True)
    args = parser.parse_args()
    output = Path(args.output)
    fixture = json.loads(Path(args.fixture).read_text())
    device = AndroidUI(args.adb, args.serial, args.port, output)
    library = fixture["library"]
    checks, settings = [], {}
    preferences = "shared_prefs/com.lumio.app_preferences.xml"
    configured = False

    def passed(name):
        checks.append(name)
        (output / "ui-checks.json").write_text(json.dumps(checks, ensure_ascii=False, indent=2))
        print("PASS:", name, flush=True)

    def tap(label, direction=1, resource=None):
        device.tap_node(scroll(device, label, direction, resource))

    def login(account):
        device.find("请输入手机号", timeout=60)
        device.type_text("请输入手机号", account["phone"])
        device.type_text("请输入密码", account["password"])
        device.tap("同意用户协议和隐私政策")
        device.tap("登录")

    def detail(route, record_id):
        device.open(route + "?" + urlencode({"id": record_id}))

    try:
        device.run("logcat", "-b", "crash", "-c")
        device.shell("pm", "clear", "com.lumio.app")
        device.shell("run-as", "com.lumio.app", "mkdir", "-p", "shared_prefs")
        xml = '<map><string name="debug_http_host">127.0.0.1:8081</string></map>'
        device.shell("run-as", "com.lumio.app", "sh", "-c", f"test ! -e {preferences} && printf '%s' '{xml}' > {preferences}")
        configured = True
        assert device.shell("run-as", "com.lumio.app", "cat", preferences) == xml
        for key, value in (("always_finish_activities", "0"), ("window_animation_scale", "1"),
                           ("transition_animation_scale", "1"), ("animator_duration_scale", "1")):
            settings[key] = device.shell("settings", "get", "global", key)
            device.shell("settings", "put", "global", key, value)
        device.shell("input", "keyevent", "KEYCODE_WAKEUP")
        device.shell("wm", "dismiss-keyguard")

        device.open("/backpack")
        login(fixture["a"])
        stats = library["stats"]
        device.find(f"已收集 {stats['uniqueItems']} 款 · 共获得 {stats['totalCopies']} 份", timeout=40)
        device.find(f"重复获得 {stats['duplicateCopies']} 份 · 权益记录 {stats['entitlementCount']} 条")
        old = library["historical"]
        tap(f"查看作品：{old['item']['title']}", resource=f"asset-{old['id']}")
        device.find("作品详情")
        device.find(f"{old['item']['title']}的作品预览")
        device.absent("作品预览读取失败")
        device.screenshot("asset-library-01-historical-preview")
        scroll(device, "画师：" + "、".join(artist["displayName"] for artist in old["item"]["artists"]))
        scroll(device, f"来源奖池：{old['pool']['title']} · 第 1 版")
        scroll(device, f"商家：{old['pool']['merchant']['displayName']}")
        passed("Visitor returns after real login to full-account asset stats; a historical v1 work retains both artist credits, its old merchant and actual watermarked preview")

        device.tap("返回")
        device.find("我的背包")
        primary, entitlement = library["primary"], library["primaryEntitlement"]
        tap(f"查看作品：{primary['item']['title']}", direction=-1, resource=f"asset-{primary['id']}")
        device.find("作品详情")
        device.find(f"{primary['item']['title']}的作品预览")
        scroll(device, "稀有 · 已获得 2 份")
        scroll(device, "共 2 条权益记录")
        tap(f"查看权益：{entitlement['title']}", resource=f"entitlement-{entitlement['id']}")
        device.find("权益详情")
        device.find(f"{entitlement['title']}的作品预览")
        scroll(device, f"记录编号：{entitlement['traceId']}")
        tap("查看取得记录")
        device.find("抽取详情")
        device.find(f"来源奖池：{entitlement['source']['pool']['title']} · 第 {entitlement['source']['pool']['version']} 版")
        for key, label in (("expired", "授权已到期"), ("exhausted", "可用次数已用完")):
            record = library[key]
            detail("/entitlement-detail", record["id"])
            device.find("权益详情")
            device.find(f"{record['title']}的作品预览")
            scroll(device, label)
            if key == "exhausted":
                scroll(device, "剩余次数：0")
            device.screenshot(f"asset-library-02-{key}")
        passed("An owned work opens each acquisition entitlement and its source draw; explicitly expired and exhausted authorizations display their actual limits")

        device.open("/draws")
        ticket, diamond = library["ticket"], library["diamond"]
        device.find("抽取记录")
        tap(f"查看抽取详情：{ticket['id']}")
        device.find("抽取详情")
        device.find(f"消耗 {ticket['chargedTickets']} 扭蛋券")
        device.find(f"抽取后余额：钻石 {ticket['walletAfterDiamonds']} · 扭蛋券 {ticket['walletAfterTickets']}")
        device.screenshot("asset-library-03-ticket-draw")
        detail("/draw-detail", diamond["id"])
        device.find(f"消耗 {diamond['chargedDiamonds']} 钻石")
        device.find(f"抽取后余额：钻石 {diamond['walletAfterDiamonds']} · 扭蛋券 {diamond['walletAfterTickets']}")
        device.screenshot("asset-library-03-diamond-draw")
        passed("Actual ticket and diamond draws show separate stored consumption and historical post-draw balances")

        device.open("/profile")
        # These real header controls must remain on screen when the gallery has
        # images. Missing native SafeAreaView width used to clip them sideways.
        device.find("账号设置", timeout=30)
        device.find("退出登录")
        device.screenshot("asset-library-04-profile-header")
        scroll(device, "我的藏品与权益")
        device.screenshot("asset-library-04-profile-gallery")
        tap("退出登录", direction=-1)
        device.find("登录 / 注册")
        device.open("/backpack")
        login(fixture["b"])
        device.find("已收集 0 款 · 共获得 0 份", timeout=40)
        scroll(device, "还没有藏品")
        device.absent(f"查看作品：{old['item']['title']}")
        tap("我的权益", direction=-1)
        device.find("暂无权益记录")
        for route, record_id, error in (
            ("/asset-detail", old["id"], "作品记录不存在"),
            ("/entitlement-detail", library["expired"]["id"], "权益记录不存在"),
            ("/draw-detail", ticket["id"], "抽取记录不存在"),
        ):
            detail(route, record_id)
            device.find(f"读取失败：{error}")
            device.absent(old["item"]["title"])
        device.open("/draws")
        device.find("暂无抽取记录")
        device.screenshot("asset-library-04-account-isolation")
        passed("A second real account has an empty library and cannot open the first account's asset, entitlement or draw URLs")
    except BaseException:
        try:
            if device.last_tree is not None:
                (output / "failure-window.xml").write_bytes((output / "last-window.xml").read_bytes())
            (output / "failure-crash.txt").write_text(device.run("logcat", "-b", "crash", "-d"))
            device.screenshot("failure")
        except Exception as diagnostic_error:
            (output / "diagnostic-error.txt").write_text(str(diagnostic_error))
        raise
    finally:
        original_error, errors = sys.exc_info()[1], []

        def cleanup(action):
            try:
                action()
            except Exception as error:
                errors.append(str(error))

        cleanup(lambda: device.shell("am", "force-stop", "com.lumio.app"))
        if configured:
            cleanup(lambda: device.shell("run-as", "com.lumio.app", "rm", "-f", preferences))
        for key, value in settings.items():
            cleanup(lambda key=key, value=value: device.shell("settings", "delete", "global", key)
                    if value == "null" else device.shell("settings", "put", "global", key, value))
        if errors:
            (output / "cleanup-errors.json").write_text(json.dumps(errors, ensure_ascii=False, indent=2))
            if original_error is None:
                raise RuntimeError("Native asset library cleanup failed; inspect cleanup-errors.json")


if __name__ == "__main__":
    main()
