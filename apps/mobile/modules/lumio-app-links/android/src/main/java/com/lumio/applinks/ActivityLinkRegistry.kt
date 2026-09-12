package com.lumio.applinks

import android.content.Intent

/** MainActivity is singleTask: its task survives recreation, its launch Intent may be stale. */
internal class ActivityLinkRegistry {
  private var taskId: Int? = null
  private var routerReady = false
  private var sequence = 0L
  private var pending: Link? = null

  data class Link(val id: String, val url: String)

  private fun readLink(intent: Intent): Link? {
    val url = intent.dataString
    return if (intent.action == Intent.ACTION_VIEW &&
      intent.data?.scheme.equals("lumio", ignoreCase = true) && url != null && url.length <= 8192
    ) Link((++sequence).toString(), url) else null
  }

  @Synchronized
  fun onCreate(intent: Intent, currentTaskId: Int) {
    routerReady = false
    if (taskId != currentTaskId) {
      // A cold process is handled by Router. A new task in an existing host needs
      // reconciliation; the same task's onCreate Intent is only historical state.
      val fromHistory = intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0
      pending = if (taskId != null && !fromHistory) readLink(intent) else null
    }
    taskId = currentTaskId
  }

  @Synchronized
  fun onNewIntent(intent: Intent) {
    // Android can deliver this immediately after onCreate, before Router has
    // re-subscribed to React Native URL events. Keep that gap's latest intent.
    pending = if (!routerReady) readLink(intent) else null
  }

  @Synchronized
  fun take(): Link? {
    routerReady = true
    return pending.also { pending = null }
  }
}
