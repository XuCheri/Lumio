package expo.modules

import android.app.Activity
import android.content.Intent
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleRegistry
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.ReactHost
import com.facebook.react.bridge.ReactContext
import com.facebook.react.interfaces.TaskInterface
import io.mockk.every
import io.mockk.mockk
import io.mockk.mockkObject
import io.mockk.unmockkAll
import io.mockk.verify
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.lang.reflect.InvocationTargetException
import java.util.concurrent.CountDownLatch
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import kotlin.coroutines.Continuation
import kotlin.coroutines.intrinsics.suspendCoroutineUninterceptedOrReturn

/** Exercise the installed Expo delegate, including its real lifecycle coroutine. */
@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
@Config(manifest = Config.NONE, sdk = [28])
class LumioActivityResultContextTest {
  private class ControlledTask : TaskInterface<Void> {
    val waiting = CountDownLatch(1)
    val interrupted = CountDownLatch(1)
    private val completed = CountDownLatch(1)
    @Volatile private var cancelled = false
    @Volatile private var error: Exception? = null

    fun finish(failure: Exception? = null, cancel: Boolean = false) {
      error = failure
      cancelled = cancel
      completed.countDown()
    }

    override fun waitForCompletion() {
      waiting.countDown()
      try {
        completed.await()
      } catch (error: InterruptedException) {
        interrupted.countDown()
        throw error
      }
    }
    override fun waitForCompletion(duration: Long, timeUnit: TimeUnit) = completed.await(duration, timeUnit)
    override fun isCompleted() = completed.count == 0L
    override fun isCancelled() = cancelled
    override fun isFaulted() = error != null
    override fun getError() = error
    override fun getResult(): Void? = null
  }

  private data class Delivered(val code: Int, val result: Int, val data: Intent?)
  private lateinit var activity: ReactActivity
  private lateinit var lifecycle: LifecycleRegistry
  private lateinit var host: ReactHost
  private lateinit var delegate: ReactActivityDelegate
  private lateinit var wrapper: ReactActivityDelegateWrapper
  private lateinit var task: ControlledTask
  private val delivered = LinkedBlockingQueue<Delivered>()
  private var context: ReactContext? = null

  @Before fun setUp() {
    Dispatchers.setMain(UnconfinedTestDispatcher())
    mockkObject(ExpoModulesPackage.Companion)
    every { ExpoModulesPackage.Companion.packageList } returns emptyList()
    activity = mockk(relaxed = true)
    lifecycle = LifecycleRegistry(activity)
    every { activity.lifecycle } returns lifecycle
    lifecycle.currentState = Lifecycle.State.RESUMED
    host = mockk(relaxed = true)
    task = ControlledTask()
    every { host.currentReactContext } answers { context }
    every { host.start() } returns task
    delegate = mockk(relaxed = true)
    every { delegate.reactHost } returns host
    every { delegate.onActivityResult(any(), any(), any()) } answers {
      delivered.add(Delivered(firstArg(), secondArg(), thirdArg()))
      Unit
    }
    wrapper = ReactActivityDelegateWrapper(activity, delegate)
    wrapper.setLoadAppReadyForTesting()
  }

  @After fun tearDown() {
    lifecycle.currentState = Lifecycle.State.DESTROYED
    Dispatchers.resetMain()
    unmockkAll()
  }

  private fun awaitDelivery(): Delivered = requireNotNull(delivered.poll(5, TimeUnit.SECONDS)) {
    "The initialized host did not receive its queued Activity result"
  }

  @Test fun coldCancellationWaitsForInitializationAndIsForwardedOnce() {
    wrapper.onActivityResult(42, Activity.RESULT_CANCELED, null)
    assertTrue(task.waiting.await(5, TimeUnit.SECONDS))
    verify(exactly = 0) { delegate.onActivityResult(any(), any(), any()) }
    task.finish()
    assertEquals(Delivered(42, Activity.RESULT_CANCELED, null), awaitDelivery())
    verify(exactly = 1) { delegate.onActivityResult(42, Activity.RESULT_CANCELED, null) }
    verify(exactly = 1) { host.start() }
  }

  @Test fun publishedContextStillWaitsUntilTheNativeModulesAreReady() {
    context = mockk(relaxed = true)
    wrapper.onActivityResult(43, Activity.RESULT_CANCELED, null)
    assertTrue(task.waiting.await(5, TimeUnit.SECONDS))
    verify(exactly = 0) { delegate.onActivityResult(any(), any(), any()) }
    task.finish()
    assertEquals(Delivered(43, Activity.RESULT_CANCELED, null), awaitDelivery())
  }

  @Test fun anAlreadyInitializedHostForwardsARegularResult() {
    task.finish()
    val result = Intent().putExtra("selected", "image")
    wrapper.onActivityResult(44, Activity.RESULT_OK, result)
    assertEquals(Delivered(44, Activity.RESULT_OK, result), awaitDelivery())
    verify(exactly = 1) { delegate.onActivityResult(44, Activity.RESULT_OK, result) }
  }

  @Test fun destructionInterruptsTheBackgroundWaitAndDoesNotReplay() {
    wrapper.onActivityResult(45, Activity.RESULT_CANCELED, null)
    assertTrue(task.waiting.await(5, TimeUnit.SECONDS))
    lifecycle.currentState = Lifecycle.State.DESTROYED
    assertTrue(task.interrupted.await(5, TimeUnit.SECONDS))
    task.finish()
    verify(exactly = 0) { delegate.onActivityResult(any(), any(), any()) }
  }

  @Test fun queuedResultsRetainTheirOrderAndAreNotReplayed() {
    val result = Intent().putExtra("selected", "image")
    wrapper.onActivityResult(46, Activity.RESULT_CANCELED, null)
    wrapper.onActivityResult(47, Activity.RESULT_OK, result)
    assertTrue(task.waiting.await(5, TimeUnit.SECONDS))
    verify(exactly = 0) { delegate.onActivityResult(any(), any(), any()) }
    task.finish()
    assertEquals(Delivered(46, Activity.RESULT_CANCELED, null), awaitDelivery())
    assertEquals(Delivered(47, Activity.RESULT_OK, result), awaitDelivery())
    verify(exactly = 2) { delegate.onActivityResult(any(), any(), any()) }
  }

  // Invoke only the installed readiness coroutine when testing its failure path,
  // so an expected native initialization exception does not escape a UI scope.
  private suspend fun awaitInstanceForTesting(): Any? = suspendCoroutineUninterceptedOrReturn { continuation ->
    val method = ReactActivityDelegateWrapper::class.java.getDeclaredMethod("awaitReactInstance", Continuation::class.java)
    method.isAccessible = true
    try {
      method.invoke(wrapper, continuation)
    } catch (error: InvocationTargetException) {
      throw error.targetException
    }
  }

  @Test fun initializationFailureRemainsAnError() {
    val error = IllegalStateException("native module initialization failed")
    task.finish(failure = error)
    val thrown = assertThrows(IllegalStateException::class.java) {
      runBlocking { awaitInstanceForTesting() }
    }
    // Coroutine stack recovery may copy an exception while retaining its meaning.
    assertEquals(error.message, thrown.message)
    verify(exactly = 0) { delegate.onActivityResult(any(), any(), any()) }
  }

  @Test fun cancelledInitializationIsNotTreatedAsReadiness() {
    task.finish(cancel = true)
    assertThrows(CancellationException::class.java) {
      runBlocking { awaitInstanceForTesting() }
    }
    verify(exactly = 0) { delegate.onActivityResult(any(), any(), any()) }
  }
}
