import assert from "node:assert/strict";
import { test } from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  withSavedRoute,
} = require("../../apps/mobile/modules/lumio-app-links/app.plugin.js");
const template = `import android.os.Bundle
class MainActivity : ReactActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(null)
  }
}`;

test("CNG restores the route before React loads and keeps RN fragment restoration disabled", () => {
  const result = withSavedRoute(template);
  assert.ok(
    result.indexOf("SavedRouteState.restore(this, savedInstanceState)") <
      result.indexOf("super.onCreate(null)"),
  );
  assert.match(
    result,
    /SavedRouteState.save\(this, outState\)\s+super.onSaveInstanceState\(outState\)/,
  );
  assert.doesNotMatch(result, /super.onCreate\(savedInstanceState\)/);
  assert.equal(withSavedRoute(result), result);
});

test("CNG refuses changed or incomplete activity templates instead of silently missing a hook", () => {
  assert.throws(
    () =>
      withSavedRoute(
        template.replace(
          "super.onCreate(null)",
          "super.onCreate(savedInstanceState)",
        ),
      ),
    /Review Lumio/,
  );
  assert.throws(
    () =>
      withSavedRoute(
        template.replace("savedInstanceState: Bundle?", "state: Bundle?"),
      ),
    /Review Lumio/,
  );
  assert.throws(
    () => withSavedRoute("// lumio-saved-route-state\n" + template),
    /incomplete/,
  );
});
