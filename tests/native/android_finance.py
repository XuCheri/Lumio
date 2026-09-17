"""Real native account-finance navigation; fixture creation stays outside the App."""
import argparse
import json
import sys
import time
from pathlib import Path
from urllib.parse import urlencode

from android_ui import AndroidUI, SnapshotUnavailable


def scroll(device, label, direction=1, attempts=65):
    """Scroll the vertical page only; status filters have a separate horizontal view."""
    previous = None
    for _ in range(attempts):
        try:
            tree = device.tree()
        except SnapshotUnavailable:
            time.sleep(0.3)
            continue
        matches = device.targets(tree, label)
        assert len(matches) <= 1, f"Ambiguous finance control: {label}"
        if matches:
            return matches[0]
        scrollers = [node for node in tree.iter("node") if node.get("scrollable") == "true"
                     and node.get("class") == "android.widget.ScrollView"]
        assert len(scrollers) == 1, f"Expected one vertical finance scroller for {label}"
        state = tuple((node.get("text"), node.get("content-desc"), node.get("bounds"))
                      for node in scrollers[0].iter("node"))
        if state == previous:
            break
        previous = state
        left, top, right, bottom = device.bounds(scrollers[0])
        start, end = top + (bottom - top) * 4 // 5, top + (bottom - top) // 5
        if direction < 0:
            start, end = end, start
        device.shell("input", "swipe", (left + right) // 2, start, (left + right) // 2, end, "350")
    raise AssertionError(f"Finance target not found while scrolling: {label}")


def main():
    parser = argparse.ArgumentParser()
    for name in ("adb", "serial", "port", "output", "fixture"):
        parser.add_argument(f"--{name}", required=True)
    args = parser.parse_args()
    output = Path(args.output)
    fixture = json.loads(Path(args.fixture).read_text())
    device = AndroidUI(args.adb, args.serial, args.port, output)
    finance = fixture["finance"]
    checks = []
    settings = {}
    preferences = "shared_prefs/com.lumio.app_preferences.xml"
    configured = False

    def passed(name):
        checks.append(name)
        (output / "ui-checks.json").write_text(json.dumps(checks, ensure_ascii=False, indent=2))
        print("PASS:", name, flush=True)

    def tap(label, direction=1):
        device.tap_node(scroll(device, label, direction))

    def login(account):
        device.find("请输入手机号", timeout=60)
        device.type_text("请输入手机号", account["phone"])
        device.type_text("请输入密码", account["password"])
        device.tap("同意用户协议和隐私政策")
        device.tap("登录")

    def balance(diamonds):
        device.find(f"钻石 {diamonds} · 扭蛋券 0\n账户余额 ¥0.00", timeout=40)

    try:
        device.run("logcat", "-b", "crash", "-c")
        # AndroidUI has already verified this disposable Lumio AVD.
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

        device.open("/wallet")
        login(fixture["a"])
        balance(finance["walletDiamonds"])
        scroll(device, "已加载 20 条")
        tap(f"查看流水订单：{finance['latestLedgerId']}")
        device.find("订单详情")
        device.find("充值 · retired_diamond_pack")
        device.find("¥37.00")
        device.find("创建于 2026-01-01 08:00:00（北京时间）")
        scroll(device, f"本笔后余额：钻石 {finance['walletDiamonds']} · 扭蛋券 0")
        device.screenshot("finance-01-topup-detail")
        passed("Real account login opens its wallet and historical recharge order at its stored 37-yuan amount and explicit Beijing timestamp")

        device.tap("返回")
        device.find("钱包")
        # The return location may retain the previous scroll position.
        tap(f"查看流水订单：{finance['memberLedgerId']}")
        device.find("会员 · retired_member_plan")
        device.find("¥98.00")
        device.find("支付渠道未记录")
        scroll(device, f"本笔后余额：钻石 {finance['memberBalance']} · 扭蛋券 0")
        device.screenshot("finance-02-member-detail")
        passed("Membership bonus links to its own historical order and preserves its earlier balance without inventing a payment")

        device.tap("返回")
        device.find("钱包")
        tap("加载更多流水")
        scroll(device, "历史流水 1")
        scroll(device, "已显示全部流水")
        device.screenshot("finance-03-ledger-last-page")
        tap("刷新钱包", direction=-1)
        scroll(device, "已加载 20 条")
        tap("我的订单", direction=-1)
        device.find("刷新订单")
        scroll(device, f"查看订单：{finance['newestOrderId']}")
        tap("加载更多订单")
        tap(f"查看订单：{finance['ids']['topup']}")
        device.find("充值 · retired_diamond_pack")
        device.find("¥37.00")
        device.tap("返回")
        device.find("我的订单")
        tap("刷新订单", direction=-1)
        scroll(device, "加载更多订单")
        device.absent(f"查看订单：{finance['ids']['topup']}")
        device.screenshot("finance-04-orders-refresh")
        passed("Wallet and order lists load a second real cursor page; returning and refreshing reset pagination to the first page")

        device.open("/profile")
        device.tap_node(device.scroll_to("退出登录"))
        device.find("登录 / 注册")
        device.open("/wallet")
        login(fixture["b"])
        balance(0)
        scroll(device, "暂无收支明细")
        device.absent("历史充值到账")
        tap("我的订单", direction=-1)
        device.find("暂无订单")
        device.absent(f"查看订单：{finance['ids']['topup']}")
        device.open("/order-detail?" + urlencode({"id": finance["ids"]["topup"]}))
        device.find("读取失败：订单不存在")
        device.absent("充值 · retired_diamond_pack")
        device.absent("¥37.00")
        device.screenshot("finance-05-account-isolation")
        passed("A second real account has an empty wallet history/order list and cannot open the previous account's order URL")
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
        original_error = sys.exc_info()[1]
        errors = []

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
                raise RuntimeError("Native finance cleanup failed; inspect cleanup-errors.json")


if __name__ == "__main__":
    main()
