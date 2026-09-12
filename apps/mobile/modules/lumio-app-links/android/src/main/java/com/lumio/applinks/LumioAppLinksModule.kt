package com.lumio.applinks

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class LumioAppLinksModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("LumioAppLinks")
    Function("takeRecreatedLink") {
      activityLinks.take()?.let { mapOf("id" to it.id, "url" to it.url) }
    }
    Function("rememberPath") { path: String ->
      appContext.currentActivity?.let { SavedRouteState.remember(it, path) }
    }
  }
}
