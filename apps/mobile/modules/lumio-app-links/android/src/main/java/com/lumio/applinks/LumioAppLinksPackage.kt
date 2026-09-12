package com.lumio.applinks

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.os.Bundle
import expo.modules.core.interfaces.Package
import expo.modules.core.interfaces.ReactActivityLifecycleListener
import java.lang.ref.WeakReference

internal val activityLinks = ActivityLinkRegistry()

class LumioAppLinksPackage : Package {
  override fun createReactActivityLifecycleListeners(activityContext: Context?): List<ReactActivityLifecycleListener> =
    listOf(object : ReactActivityLifecycleListener {
      private var activity = WeakReference<Activity>(null)

      override fun onCreate(current: Activity?, savedInstanceState: Bundle?) {
        activity = WeakReference(current)
        current?.intent?.let { activityLinks.onCreate(it, current.taskId) }
      }

      override fun onNewIntent(intent: Intent?): Boolean {
        if (intent != null) {
          activityLinks.onNewIntent(intent)
          // Keep Linking.getInitialURL consistent with the latest warm intent.
          activity.get()?.intent = intent
        }
        return false
      }

      override fun onDestroy(current: Activity?) {
        activity.clear()
      }
    })
}
