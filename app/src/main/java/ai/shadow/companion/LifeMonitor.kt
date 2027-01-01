package ai.shadow.companion

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager

object LifeMonitor {
    @Volatile private var registered = false

    fun start(context: Context) {
        if (registered) return
        val app = context.applicationContext
        val filter = IntentFilter().apply {
            addAction(Intent.ACTION_SCREEN_ON)
            addAction(Intent.ACTION_SCREEN_OFF)
            addAction(Intent.ACTION_USER_PRESENT)
            addAction(Intent.ACTION_POWER_CONNECTED)
            addAction(Intent.ACTION_POWER_DISCONNECTED)
        }
        app.registerReceiver(ScreenReceiver(), filter)
        registered = true
        StepReader.start(app)
        SleepSignals.register(app)
        HealthConnectReader.refresh(app)
        PiDelivery.schedule(app)
        val charging = app.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
            ?.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) ?: 0
        if (charging != 0) LifeStore.addEvent(app, "charge_on")
    }

    class ScreenReceiver : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent?) {
            val kind = when (intent?.action) {
                Intent.ACTION_SCREEN_ON -> "screen_on"
                Intent.ACTION_SCREEN_OFF -> "screen_off"
                Intent.ACTION_USER_PRESENT -> "unlock"
                Intent.ACTION_POWER_CONNECTED -> "charge_on"
                Intent.ACTION_POWER_DISCONNECTED -> "charge_off"
                else -> return
            }
            LifeStore.addEvent(context.applicationContext, kind)
        }
    }
}
