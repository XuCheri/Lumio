package com.lumio.applinks

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28], manifest = Config.NONE)
class SavedRouteStateTest {
  private fun activity(url: String = "lumio://watermark/renders") =
    Robolectric.buildActivity(Activity::class.java).get().apply {
      intent = Intent(Intent.ACTION_VIEW, Uri.parse(url))
    }

  private fun savedPath(): Bundle {
    val original = activity()
    SavedRouteState.restore(original, null)
    SavedRouteState.remember(original, "/watermark/editor?fresh=a%2Fb&kind=text")
    return Bundle().also { SavedRouteState.save(original, it) }
  }

  @Test fun aNewActivityRestoresTheCurrentPageFromSystemSavedState() {
    val saved = savedPath()
    val recreated = activity()
    SavedRouteState.restore(recreated, saved)
    assertEquals("lumio:///watermark/editor?fresh=a%2Fb&kind=text", recreated.intent.dataString)
    val next = Bundle()
    SavedRouteState.save(recreated, next)
    val recreatedAgain = activity()
    SavedRouteState.restore(recreatedAgain, next)
    assertEquals(recreated.intent.dataString, recreatedAgain.intent.dataString)
  }

  @Test fun aDifferentIncomingUrlWinsOverSavedNavigation() {
    val incoming = activity("lumio://watermark/apply?draftId=new")
    SavedRouteState.restore(incoming, savedPath())
    assertEquals("lumio://watermark/apply?draftId=new", incoming.intent.dataString)
  }

  @Test fun aColdLaunchOrAnotherActivityDoesNotInheritASavedPath() {
    savedPath()
    val cold = activity()
    SavedRouteState.restore(cold, null)
    assertEquals("lumio://watermark/renders", cold.intent.dataString)
    val empty = Bundle()
    SavedRouteState.save(cold, empty)
    assertTrue(empty.isEmpty)
  }

  @Test fun externalAndInvalidRoutesCannotOverwriteTheLastLocalPath() {
    val original = activity()
    SavedRouteState.restore(original, null)
    SavedRouteState.remember(original, "/watermark/editor")
    for (invalid in listOf("https://example.com", "//example.com", "/a\\b", "/a\n", "/" + "a".repeat(8192))) {
      SavedRouteState.remember(original, invalid)
    }
    val saved = Bundle()
    SavedRouteState.save(original, saved)
    val recreated = activity()
    SavedRouteState.restore(recreated, saved)
    assertEquals("lumio:///watermark/editor", recreated.intent.dataString)
  }
}
