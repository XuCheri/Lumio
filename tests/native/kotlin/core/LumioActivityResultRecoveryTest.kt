package expo.modules.kotlin.activityresult

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.os.Bundle
import androidx.appcompat.app.AppCompatActivity
import expo.modules.kotlin.providers.CurrentActivityProvider
import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(manifest = Config.NONE, sdk = [28])
class LumioActivityResultRecoveryTest {
  class TestActivity : AppCompatActivity() {
    override fun onCreate(state: Bundle?) {
      setTheme(androidx.appcompat.R.style.Theme_AppCompat)
      super.onCreate(state)
    }
  }

  private val contract = object : AppContextActivityResultContract<String, String> {
    override fun createIntent(context: Context, input: String) = Intent("lumio.PICK")
    override fun parseResult(input: String, resultCode: Int, intent: Intent?) =
      "$input:${intent?.getStringExtra("image") ?: "cancel"}"
  }

  private fun registry(activity: AppCompatActivity) = AppContextActivityResultRegistry(
    object : CurrentActivityProvider { override val currentActivity = activity }
  )
  private fun result() = Intent().putExtra("image", "selected")

  @Test fun survivingContextDeliversToOriginalCallbackAfterActivityDestruction() {
    val original = Robolectric.buildActivity(TestActivity::class.java).setup()
    val activity = original.get()
    val registry = registry(activity)
    val received = mutableListOf<String>()
    val fallback = mutableListOf<String>()
    val launcher = registry.register("picker", activity, contract) { _, value -> fallback.add(value) }
    launcher.launch("original") { received.add(it) }
    val request = shadowOf(activity).nextStartedActivityForResult.requestCode
    original.pause().stop().destroy()
    val replacement = Robolectric.buildActivity(TestActivity::class.java).setup()
    registry.rebindLifecycle(replacement.get())
    assertTrue(registry.dispatchResult(request, Activity.RESULT_OK, result()))
    assertEquals(listOf("original:selected"), received)
    assertTrue(fallback.isEmpty())
    replacement.pause().stop().destroy()
  }

  @Test fun newContextRestoresInputAndUsesFallbackExactlyOnce() {
    val original = Robolectric.buildActivity(TestActivity::class.java).setup()
    val activity = original.get()
    val first = registry(activity)
    val launcher = first.register("picker", activity, contract) { _, _ -> fail("Old fallback") }
    launcher.launch("saved") { fail("Old process callback") }
    val request = shadowOf(activity).nextStartedActivityForResult.requestCode
    first.persistInstanceState(activity)
    original.pause().stop().destroy()

    val next = Robolectric.buildActivity(TestActivity::class.java).create()
    val restored = registry(next.get())
    restored.restoreInstanceState(next.get())
    val received = mutableListOf<String>()
    // Android can deliver before the new owner has started and before registration.
    assertTrue(restored.dispatchResult(request, Activity.RESULT_OK, result()))
    restored.register("picker", next.get(), contract) { _, value -> received.add(value) }
    next.start().resume().visible()
    assertEquals(listOf("saved:selected"), received)
    // A duplicate OS delivery must not become a second queued result on recreation.
    restored.dispatchResult(request, Activity.RESULT_OK, result())
    next.pause().stop().destroy()
    val again = Robolectric.buildActivity(TestActivity::class.java).setup()
    restored.rebindLifecycle(again.get())
    assertEquals(listOf("saved:selected"), received)
    again.pause().stop().destroy()
  }

  @Test fun explicitUnregistrationIsNotReattached() {
    val original = Robolectric.buildActivity(TestActivity::class.java).setup()
    val activity = original.get()
    val registry = registry(activity)
    val launcher = registry.register("picker", activity, contract) { _, _ -> fail("Removed fallback") }
    launcher.launch("removed") { fail("Removed callback") }
    val request = shadowOf(activity).nextStartedActivityForResult.requestCode
    registry.unregister("picker")
    original.pause().stop().destroy()
    val next = Robolectric.buildActivity(TestActivity::class.java).setup()
    registry.rebindLifecycle(next.get())
    registry.dispatchResult(request, Activity.RESULT_OK, result())
    next.pause().stop().destroy()
  }

  @Test fun processDeathWithoutHostDestroyStillRestoresTheLaunchedRequest() {
    val original = Robolectric.buildActivity(TestActivity::class.java).setup()
    val activity = original.get()
    val first = registry(activity)
    val launcher = first.register("picker", activity, contract) { _, _ -> fail("Old fallback") }
    launcher.launch("saved-before-picker") { fail("Dead process callback") }
    val request = shadowOf(activity).nextStartedActivityForResult.requestCode
    // Android may kill a stopped process without sending onDestroy to ReactHost.
    original.pause().stop()
    val next = Robolectric.buildActivity(TestActivity::class.java).create()
    val restored = registry(next.get())
    restored.restoreInstanceState(next.get())
    val received = mutableListOf<String>()
    assertTrue(restored.dispatchResult(request, Activity.RESULT_OK, result()))
    restored.register("picker", next.get(), contract) { _, value -> received.add(value) }
    next.start().resume().visible()
    assertEquals(listOf("saved-before-picker:selected"), received)
    next.pause().stop().destroy()
    original.destroy()
  }

  @Test fun managerRestoresBeforeAnEarlyResultAndBeforeModuleRegistration() {
    val original = Robolectric.buildActivity(TestActivity::class.java).setup()
    val first = ActivityResultsManager(object : CurrentActivityProvider {
      override val currentActivity = original.get()
    })
    first.onHostResume(original.get())
    val launcher = runBlocking { first.registerForActivityResult(contract) { _, _ -> fail("Old fallback") } }
    launcher.launch("early") { fail("Dead callback") }
    val request = shadowOf(original.get()).nextStartedActivityForResult.requestCode
    original.pause().stop()

    val next = Robolectric.buildActivity(TestActivity::class.java).create()
    val restored = ActivityResultsManager(object : CurrentActivityProvider {
      override val currentActivity = next.get()
    })
    restored.onActivityResult(next.get(), request, Activity.RESULT_OK, result())
    restored.onHostResume(next.get())
    val received = mutableListOf<String>()
    runBlocking { restored.registerForActivityResult(contract) { _, value -> received.add(value) } }
    next.start().resume().visible()
    assertEquals(listOf("early:selected"), received)
    next.pause().stop().destroy()
    original.destroy()
  }

  @Test fun completedLaunchIsNotRestoredAsPendingAfterProcessDeath() {
    val original = Robolectric.buildActivity(TestActivity::class.java).setup()
    val first = registry(original.get())
    val received = mutableListOf<String>()
    val launcher = first.register("picker", original.get(), contract) { _, _ -> fail("Old fallback") }
    launcher.launch("completed") { received.add(it) }
    val request = shadowOf(original.get()).nextStartedActivityForResult.requestCode
    first.dispatchResult(request, Activity.RESULT_OK, result())
    assertEquals(listOf("completed:selected"), received)
    original.pause().stop()

    val next = Robolectric.buildActivity(TestActivity::class.java).create()
    val restored = registry(next.get())
    restored.restoreInstanceState(next.get())
    restored.dispatchResult(request, Activity.RESULT_OK, result())
    val fallback = mutableListOf<String>()
    restored.register("picker", next.get(), contract) { _, value -> fallback.add(value) }
    next.start().resume().visible()
    assertTrue(fallback.isEmpty())
    next.pause().stop().destroy()
    original.destroy()
  }

  @Test fun reversedModuleRegistrationOrderKeepsResultsWithTheirOriginalModule() {
    val original = Robolectric.buildActivity(TestActivity::class.java).setup()
    val first = ActivityResultsManager(object : CurrentActivityProvider {
      override val currentActivity = original.get()
    })
    first.onHostResume(original.get())
    val caller = DefaultAppContextActivityResultCaller(first)
    val picker = runBlocking { caller.forModule("Picker").registerForActivityResult(contract) { _, _ -> fail("Old fallback") } }
    runBlocking { caller.forModule("MediaLibrary").registerForActivityResult(contract) { _, _ -> fail("Wrong module") } }
    picker.launch("picker-input") { fail("Dead process") }
    val request = shadowOf(original.get()).nextStartedActivityForResult.requestCode
    original.pause().stop()

    val next = Robolectric.buildActivity(TestActivity::class.java).create()
    val restored = ActivityResultsManager(object : CurrentActivityProvider {
      override val currentActivity = next.get()
    })
    restored.onActivityResult(next.get(), request, Activity.RESULT_OK, result())
    restored.onHostResume(next.get())
    val restoredCaller = DefaultAppContextActivityResultCaller(restored)
    val received = mutableListOf<String>()
    // The other module registers first in the new process, even using the same
    // contract class. Only the original module may receive the saved input.
    runBlocking { restoredCaller.forModule("MediaLibrary").registerForActivityResult(contract) { _, _ -> fail("Cross-module result") } }
    runBlocking { restoredCaller.forModule("Picker").registerForActivityResult(contract) { _, value -> received.add(value) } }
    next.start().resume().visible()
    assertEquals(listOf("picker-input:selected"), received)
    next.pause().stop().destroy()
    original.destroy()
  }
}
