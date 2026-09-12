const { withMainActivity } = require("expo/config-plugins");

function withSavedRoute(contents) {
  if (contents.includes("// lumio-saved-route-state")) {
    if (
      !contents.includes("SavedRouteState.save(this, outState)") ||
      !contents.includes("SavedRouteState.restore(this, savedInstanceState)")
    ) {
      throw new Error("Lumio saved-route hooks are incomplete");
    }
    return contents;
  }
  if (
    !contents.includes("super.onCreate(null)") ||
    !contents.includes("import android.os.Bundle") ||
    !contents.includes(
      "  override fun onCreate(savedInstanceState: Bundle?) {",
    ) ||
    contents.includes("override fun onSaveInstanceState")
  ) {
    throw new Error(
      "Review Lumio route restoration against the new Expo MainActivity template",
    );
  }
  return contents
    .replace(
      "  override fun onCreate(savedInstanceState: Bundle?) {",
      `  // lumio-saved-route-state
  override fun onSaveInstanceState(outState: Bundle) {
    com.lumio.applinks.SavedRouteState.save(this, outState)
    super.onSaveInstanceState(outState)
  }

  override fun onCreate(savedInstanceState: Bundle?) {`,
    )
    .replace(
      "super.onCreate(null)",
      "com.lumio.applinks.SavedRouteState.restore(this, savedInstanceState)\n    super.onCreate(null)",
    );
}

module.exports = (config) =>
  withMainActivity(config, (mod) => {
    if (mod.modResults.language !== "kt")
      throw new Error("Lumio requires the Kotlin MainActivity template");
    mod.modResults.contents = withSavedRoute(mod.modResults.contents);
    return mod;
  });
module.exports.withSavedRoute = withSavedRoute;
