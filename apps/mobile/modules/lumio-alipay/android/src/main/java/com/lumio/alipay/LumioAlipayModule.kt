package com.lumio.alipay

import com.alipay.sdk.app.EnvUtils
import com.alipay.sdk.app.PayTask
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean

class LumioAlipayModule : Module() {
  companion object {
    // Guards all module instances, including a JS reload while the cashier is still open.
    private val paying = AtomicBoolean(false)
  }

  override fun definition() = ModuleDefinition {
    Name("LumioAlipay")
    Function("requestId") { UUID.randomUUID().toString() }

    AsyncFunction("pay") { orderString: String, environment: String, promise: Promise ->
      val activity = appContext.currentActivity
      if (activity == null || activity.isFinishing || orderString.isBlank() || orderString.length > 32768 ||
          environment !in listOf("production", "sandbox")) {
        promise.reject("E_ALIPAY_INPUT", "无法打开支付宝付款", null)
      } else if (!paying.compareAndSet(false, true)) {
        promise.reject("E_ALIPAY_BUSY", "已有付款正在处理", null)
      } else {
        // Do not create PayTask, initialize the SDK, or send any vendor request at app startup.
        // payV2 is blocking and must run outside the Android UI thread.
        Thread {
          try {
            EnvUtils.setEnv(if (environment == "sandbox") EnvUtils.EnvEnum.SANDBOX else EnvUtils.EnvEnum.ONLINE)
            val result = PayTask(activity).payV2(orderString, true)
            // Never return or log the raw receipt / buyer data. The backend confirms payment independently.
            promise.resolve(mapOf("resultStatus" to (result["resultStatus"] ?: "unknown")))
          } catch (_: Exception) {
            promise.reject("E_ALIPAY_UNKNOWN", "付款结果待确认，请同步购买记录", null)
          } finally {
            paying.set(false)
          }
        }.start()
      }
    }
  }
}
