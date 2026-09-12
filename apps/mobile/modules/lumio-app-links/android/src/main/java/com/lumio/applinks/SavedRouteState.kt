package com.lumio.applinks

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import java.util.WeakHashMap

/** Keep just the current route in Android's saved state, without restoring RN fragments. */
object SavedRouteState {
  private const val PATH = "com.lumio.applinks.path"
  private const val BASE_URI = "com.lumio.applinks.base_uri"
  private const val BASE_ACTION = "com.lumio.applinks.base_action"
  private data class State(val baseUri: String?, val baseAction: String?, var path: String?)
  private val states = WeakHashMap<Activity, State>()

  private fun valid(path: String?) = path != null && path.length <= 8192 &&
    path.startsWith("/") && !path.startsWith("//") &&
    path.none { it == '\\' || it.code < 32 || it.code == 127 }

  @Synchronized
  fun restore(activity: Activity, saved: Bundle?) {
    val intent = activity.intent
    val baseUri = intent?.dataString
    val baseAction = intent?.action
    val path = saved?.getString(PATH)
    val sameLaunch = saved != null && saved.getString(BASE_URI) == baseUri &&
      saved.getString(BASE_ACTION) == baseAction
    val restored = path?.takeIf { sameLaunch && valid(it) }
    if (restored != null) {
      activity.intent = Intent(intent).setAction(Intent.ACTION_VIEW)
        .setData(Uri.parse("lumio://$restored"))
    }
    states[activity] = State(baseUri, baseAction, restored)
  }

  @Synchronized
  fun remember(activity: Activity, path: String) {
    if (valid(path)) states[activity]?.path = path
  }

  @Synchronized
  fun save(activity: Activity, saved: Bundle) {
    val state = states[activity] ?: return
    if (!valid(state.path)) return
    saved.putString(PATH, state.path)
    saved.putString(BASE_URI, state.baseUri)
    saved.putString(BASE_ACTION, state.baseAction)
  }
}
