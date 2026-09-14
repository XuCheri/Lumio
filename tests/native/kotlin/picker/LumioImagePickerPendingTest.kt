package expo.modules.imagepicker

import android.net.Uri
import android.os.Bundle
import androidx.activity.result.ActivityResultCallback
import expo.modules.imagepicker.contracts.ImagePickerContractResult
import expo.modules.kotlin.activityresult.AppContextActivityResultCaller
import expo.modules.kotlin.activityresult.AppContextActivityResultContract
import expo.modules.kotlin.activityresult.AppContextActivityResultFallbackCallback
import expo.modules.kotlin.activityresult.AppContextActivityResultLauncher
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.events.EventEmitter
import expo.modules.kotlin.functions.SuspendFunctionComponent
import expo.modules.kotlin.modules.Module
import io.mockk.every
import io.mockk.mockk
import io.mockk.unmockkAll
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.After
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.Serializable
import java.lang.ref.WeakReference

@RunWith(RobolectricTestRunner::class)
@Config(manifest = Config.NONE, sdk = [28])
class LumioImagePickerPendingTest {
  private class Harness {
    private val module = ImagePickerModule()
    private val definition = module.definition()
    private var fallback: ((ImagePickerContractResult) -> Unit)? = null
    private val options = ImagePickerOptions()
    val events = mutableListOf<String>()
    var onAvailable: (() -> Unit)? = null

    init {
      val context = mockk<AppContext>(relaxed = true)
      val emitter = mockk<EventEmitter>(relaxed = true)
      every { context.eventEmitter(module) } returns emitter
      every { emitter.emit(any<String>(), any<Bundle>()) } answers {
        events.add(firstArg())
        onAvailable?.invoke()
        Unit
      }
      Module::class.java.getDeclaredField("_appContextHolder").apply {
        isAccessible = true
        set(module, WeakReference(context))
      }
      assertTrue(definition.eventsDefinition!!.names.contains("onPendingResultAvailable"))
      val caller = object : AppContextActivityResultCaller {
        @Suppress("UNCHECKED_CAST")
        override suspend fun <I : Serializable, O> registerForActivityResult(
          contract: AppContextActivityResultContract<I, O>,
          fallbackCallback: AppContextActivityResultFallbackCallback<I, O>
        ): AppContextActivityResultLauncher<I, O> {
          if (contract.javaClass.simpleName == "ImageLibraryContract") {
            fallback = { result ->
              fallbackCallback.onActivityResult(options.toImageLibraryContractOptions() as I, result as O)
            }
          }
          return object : AppContextActivityResultLauncher<I, O>() {
            override val contract = contract
            override fun launch(input: I, callback: ActivityResultCallback<O>) {
              callback.onActivityResult(ImagePickerContractResult.Cancelled as O)
            }
          }
        }
      }
      runBlocking { definition.registerContracts!!.invoke(caller) }
    }

    fun deliver(result: ImagePickerContractResult) = requireNotNull(fallback).invoke(result)

    // Execute the real JS-exposed coroutine body without a JSI runtime. Reflection
    // is limited to this pinned Expo test harness, not application code. The OS
    // contract boundary is simulated; image bytes and native UI are tested separately.
    @Suppress("UNCHECKED_CAST")
    private fun invoke(name: String, vararg args: Any?): Any? {
      val function = definition.asyncFunctions.getValue(name) as SuspendFunctionComponent
      val field = SuspendFunctionComponent::class.java.getDeclaredField("body")
      field.isAccessible = true
      val body = field.get(function) as suspend CoroutineScope.(Array<out Any?>) -> Any?
      return runBlocking { body.invoke(this, args) }
    }

    fun pending() = invoke("getPendingResultAsync") as ImagePickerResponse?
    fun cancelNewSelection() = invoke("launchImageLibraryAsync", options) as ImagePickerResponse
  }

  @After fun cleanMocks() = unmockkAll()

  @Test fun lateFallbackPublishesOnlyAfterTheResultCanBeConsumed() {
    val h = Harness()
    val received = mutableListOf<ImagePickerResponse>()
    assertNull(h.pending())
    h.onAvailable = { received.add(requireNotNull(h.pending())) }
    h.deliver(ImagePickerContractResult.Cancelled)
    assertEquals(listOf("onPendingResultAvailable"), h.events)
    assertTrue(received.single().canceled)
    assertNull(h.pending())
  }

  @Test fun cancellationSurvivesFallbackAndIsConsumedOnce() {
    val h = Harness()
    assertNull(h.pending())
    h.deliver(ImagePickerContractResult.Cancelled)
    val response = h.pending()
    assertNotNull("Cancellation must be distinguishable from an unfinished picker", response)
    assertTrue(response!!.canceled)
    assertNull(response.assets)
    assertNull(h.pending())
  }

  @Test fun recoveredErrorIsReportedOnceInsteadOfLeavingTheSelectionWaiting() {
    val h = Harness()
    h.deliver(ImagePickerContractResult.Error)
    assertThrows(FailedToPickMediaException::class.java) { h.pending() }
    assertNull(h.pending())
  }

  @Test fun successfulFallbackStillDeliversTheOriginalAssetOnce() {
    val h = Harness()
    // Unknown media type takes the ordinary pass-through path without image decoding.
    val uri = Uri.parse("content://lumio-test/image/1")
    h.deliver(ImagePickerContractResult.Success(listOf(null to uri)))
    val response = h.pending()!!
    assertFalse(response.canceled)
    assertEquals(uri.toString(), response.assets!!.single().uri)
    assertNull(h.pending())
  }

  @Test fun aNewPickerClearsUnclaimedResultsFromThePreviousSelection() {
    val h = Harness()
    h.deliver(ImagePickerContractResult.Success(emptyList()))
    assertTrue(h.cancelNewSelection().canceled)
    assertNull("Old success must not become the new selection's result", h.pending())
  }
}
