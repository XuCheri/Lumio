package com.lumio.applinks

import android.content.Intent
import android.net.Uri
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28], manifest = Config.NONE)
class ActivityLinkRegistryTest {
  private fun link(url: String = "lumio://watermark/renders") = Intent(Intent.ACTION_VIEW, Uri.parse(url))

  private fun running() = ActivityLinkRegistry().also {
    it.onCreate(link(), 1)
    assertNull(it.take())
  }

  @Test fun coldStartBelongsToTheOrdinaryRouter() {
    val registry = ActivityLinkRegistry()
    registry.onCreate(link(), 1)
    assertNull(registry.take())
  }

  @Test fun ordinaryRecreationDoesNotReplayTheOriginalLaunchIntent() {
    val registry = running()
    // Android restores the server's original Intent, not our in-process clone.
    registry.onCreate(link(), 1)
    assertNull(registry.take())
  }

  @Test fun newIntentBeforeTheRecreatedRouterMountsIsDeliveredExactlyOnce() {
    val registry = running()
    registry.onCreate(link(), 1)
    registry.onNewIntent(link("lumio://watermark/editor?fresh=first"))
    assertEquals("lumio://watermark/editor?fresh=first", registry.take()?.url)
    assertNull(registry.take())
  }

  @Test fun theSameUrlIsStillANewRequest() {
    val registry = running()
    registry.onCreate(link(), 1)
    registry.onNewIntent(link())
    val first = registry.take()
    registry.onCreate(link(), 1)
    registry.onNewIntent(link())
    val second = registry.take()
    assertNotNull(first)
    assertNotNull(second)
    assertEquals(first?.url, second?.url)
    assertNotEquals(first?.id, second?.id)
  }

  @Test fun warmLinksUseTheOrdinaryEventWithoutBeingReplayed() {
    val registry = running()
    registry.onNewIntent(link("lumio://watermark/editor"))
    assertNull(registry.take())
    registry.onCreate(link(), 1)
    assertNull(registry.take())
  }

  @Test fun anUnclaimedLinkSurvivesAnotherRecreation() {
    val registry = running()
    registry.onCreate(link(), 1)
    registry.onNewIntent(link("lumio://watermark/editor?fresh=pending"))
    registry.onCreate(link(), 1)
    assertEquals("lumio://watermark/editor?fresh=pending", registry.take()?.url)
    assertNull(registry.take())
  }

  @Test fun processDeathLeavesInitialLinkHandlingToTheNewRouter() {
    val previous = running()
    previous.onCreate(link(), 1)
    previous.onNewIntent(link("lumio://watermark/editor"))
    val restarted = ActivityLinkRegistry()
    restarted.onCreate(link(), 1)
    assertNull(restarted.take())
  }

  @Test fun aNewTaskInTheSurvivingHostHandlesItsInitialLink() {
    val registry = running()
    registry.onCreate(link("lumio://watermark/editor"), 2)
    assertEquals("lumio://watermark/editor", registry.take()?.url)
    registry.onCreate(link().addFlags(Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY), 3)
    assertNull(registry.take())
  }

  @Test fun aNewerRequestReplacesAnUnclaimedLink() {
    val registry = running()
    registry.onCreate(link(), 1)
    registry.onNewIntent(link("lumio://watermark/editor"))
    registry.onNewIntent(link())
    assertEquals("lumio://watermark/renders", registry.take()?.url)
  }

  @Test fun launcherAndForeignSchemesClearAPendingLinkWithoutNavigating() {
    val registry = running()
    registry.onCreate(link(), 1)
    registry.onNewIntent(link())
    registry.onNewIntent(Intent(Intent.ACTION_MAIN))
    assertNull(registry.take())
    registry.onCreate(link(), 1)
    registry.onNewIntent(link("https://example.com/"))
    assertNull(registry.take())
  }
}
