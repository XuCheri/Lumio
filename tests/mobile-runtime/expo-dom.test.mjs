import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import vm from "node:vm";
import ts from "typescript";

const mobileRequire = createRequire(resolve("apps/mobile/package.json"));
const expo = dirname(mobileRequire.resolve("expo/package.json"));

// Drive the installed dependency's real effects and messages. Native view and
// hook scheduling are controlled here; actual Fabric is covered by the emulator.
function hooks() {
  const refs = [];
  let cursor = 0;
  let effects = [];
  return {
    forwardRef: (fn) => fn,
    useRef(value) {
      return (refs[cursor++] ??= { current: value });
    },
    useState: (value) => [
      typeof value === "function" ? value() : value,
      () => {},
    ],
    useCallback: (fn) => fn,
    useMemo: (fn) => fn(),
    useEffect: (fn) => effects.push(fn),
    startTransition: (fn) => fn(),
    createElement: (_type, props) => props,
    render(fn) {
      cursor = 0;
      effects = [];
      return fn();
    },
    flush() {
      effects.forEach((fn) => fn());
    },
  };
}
function load(file, stubs, globals = {}) {
  const source = readFileSync(resolve(expo, "src/dom", file), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.React,
      esModuleInterop: true,
    },
  });
  const module = { exports: {} };
  vm.runInNewContext(outputText, {
    module,
    exports: module.exports,
    __DEV__: false,
    process: { env: { NODE_ENV: "production", EXPO_OS: "android" } },
    require(id) {
      assert.ok(id in stubs, `Unexpected dependency: ${id}`);
      return stubs[id];
    },
    ...globals,
  });
  return module.exports;
}
function wrapper() {
  const react = hooks();
  const sent = [];
  const view = { injectJavaScript: (script) => sent.push(JSON.parse(script)) };
  const Component = load("webview-wrapper.tsx", {
    react,
    "react-native": { AppState: { currentState: "active" } },
    "./base": { getBaseURL: () => "https://test.invalid" },
    "./global-events": { _emitGlobalEvent() {} },
    "./injection": { getInjectEventScript: JSON.stringify },
    "./webview/ExpoDOMWebView": {},
    "./webview/RNWebView": {},
    "./webview/useDebugZeroHeight": { useDebugZeroHeight: () => ({}) },
  }).default;
  let current;
  return {
    sent,
    render(value) {
      current = react.render(() =>
        Component({ filePath: "test.js", value }, null),
      );
      current.ref.current = view;
      react.flush();
    },
    ready() {
      current.onMessage({ nativeEvent: { data: '{"type":"$$dom_ready"}' } });
    },
    reload() {
      current.onLoadStart({});
    },
  };
}

test("DOM props wait for readiness and deliver the latest pre-load value", () => {
  const f = wrapper();
  f.render("initial");
  f.render("updated-before-ready");
  assert.equal(f.sent.length, 0);
  f.ready();
  assert.equal(f.sent.length, 1);
  assert.equal(f.sent[0].data.props.value, "updated-before-ready");
  f.render("updated-after-ready");
  assert.equal(f.sent.at(-1).data.props.value, "updated-after-ready");
});

test("DOM reload waits for the new page listener instead of dropping changed props", () => {
  const f = wrapper();
  f.render("first");
  f.ready();
  f.reload();
  f.render("during-reload");
  assert.equal(f.sent.length, 1);
  f.ready();
  assert.equal(f.sent.length, 2);
  assert.equal(f.sent.at(-1).data.props.value, "during-reload");
});

test("DOM entry installs its props listener before telling native it is ready", () => {
  const react = hooks();
  let listener;
  const sent = [];
  let Root;
  load(
    "dom-entry.tsx",
    {
      react,
      "@expo/metro-runtime": {},
      "./marshal": {
        getActionsObject: () => ({}),
        addEventListener(fn) {
          listener = fn;
          return () => {};
        },
      },
      "./webview-bridge": {
        getWebViewBridge: () => ({
          postMessage(value) {
            assert.equal(typeof listener, "function");
            sent.push(JSON.parse(value));
          },
        }),
      },
      "../launch/registerRootComponent": (fn) => {
        Root = fn;
      },
    },
    {
      window: {
        $$EXPO_DOM_HOST_OS: "android",
        $$EXPO_INITIAL_PROPS: { names: [], props: {} },
      },
    },
  ).registerDOMComponent(() => null);
  react.render(() => Root({}));
  react.flush();
  assert.deepEqual(sent, [{ type: "$$dom_ready", data: null }]);
});
