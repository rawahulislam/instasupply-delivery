package expo.modules.batterystatus

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager
import android.os.Build
import android.os.PowerManager
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// Reads battery level, charging state and Battery Saver with Android
// framework APIs only. Emits "onBatteryChange" while JS is listening.
class BatteryStatusModule : Module() {
  private var receiver: BroadcastReceiver? = null
  private var lastSent: Map<String, Any>? = null

  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("BatteryStatus")

    Events("onBatteryChange")

    AsyncFunction("getStatusAsync") {
      readStatus(null)
    }

    OnStartObserving {
      register()
    }

    OnStopObserving {
      unregister()
    }

    OnDestroy {
      unregister()
    }
  }

  private fun readStatus(intent: Intent?): Map<String, Any> {
    val sticky = intent ?: context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))

    val manager = context.getSystemService(Context.BATTERY_SERVICE) as BatteryManager
    val capacity = manager.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)
    val level: Double = if (capacity in 0..100) {
      capacity / 100.0
    } else {
      val raw = sticky?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
      val scale = sticky?.getIntExtra(BatteryManager.EXTRA_SCALE, -1) ?: -1
      if (raw >= 0 && scale > 0) raw.toDouble() / scale else -1.0
    }

    val state = when (sticky?.getIntExtra(BatteryManager.EXTRA_STATUS, -1)) {
      BatteryManager.BATTERY_STATUS_CHARGING -> "charging"
      BatteryManager.BATTERY_STATUS_FULL -> "full"
      BatteryManager.BATTERY_STATUS_DISCHARGING,
      BatteryManager.BATTERY_STATUS_NOT_CHARGING -> "unplugged"
      else -> "unknown"
    }

    val power = context.getSystemService(Context.POWER_SERVICE) as PowerManager

    return mapOf(
      "level" to level,
      "state" to state,
      "isLowPowerMode" to power.isPowerSaveMode
    )
  }

  private fun register() {
    if (receiver != null) return
    val r = object : BroadcastReceiver() {
      override fun onReceive(c: Context?, intent: Intent?) {
        val batteryIntent = if (intent?.action == Intent.ACTION_BATTERY_CHANGED) intent else null
        val status = readStatus(batteryIntent)
        // ACTION_BATTERY_CHANGED fires often (temperature, voltage); only emit real changes.
        if (status != lastSent) {
          lastSent = status
          sendEvent("onBatteryChange", status)
        }
      }
    }
    val filter = IntentFilter().apply {
      addAction(Intent.ACTION_BATTERY_CHANGED)
      addAction(PowerManager.ACTION_POWER_SAVE_MODE_CHANGED)
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      context.registerReceiver(r, filter, Context.RECEIVER_NOT_EXPORTED)
    } else {
      context.registerReceiver(r, filter)
    }
    receiver = r
  }

  private fun unregister() {
    receiver?.let {
      try {
        context.unregisterReceiver(it)
      } catch (_: Exception) {
        // already unregistered or context gone
      }
    }
    receiver = null
    lastSent = null
  }
}
