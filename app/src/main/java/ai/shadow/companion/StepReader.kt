package ai.shadow.companion

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager

object StepReader : SensorEventListener {
    @Volatile private var started = false
    private var app: Context? = null

    fun start(context: Context) {
        if (started) return
        val manager = context.applicationContext.getSystemService(SensorManager::class.java) ?: return
        val sensor = manager.getDefaultSensor(Sensor.TYPE_STEP_COUNTER) ?: return
        manager.registerListener(this, sensor, SensorManager.SENSOR_DELAY_NORMAL)
        started = true
        app = context.applicationContext
    }

    override fun onSensorChanged(event: SensorEvent?) {
        val context = app ?: return
        val total = event?.values?.firstOrNull() ?: return
        val prefs = LifeStore.prefs(context)
        val today = IstCalendar.dayKey()
        val savedDay = prefs.getString("steps_day", "")
        val last = prefs.getFloat("steps_last_total", -1f)
        var steps = if (savedDay == today) prefs.getInt("steps_today", 0) else 0
        if (savedDay == today && last >= 0f) {
            val delta = if (total >= last) (total - last).toInt() else total.toInt()
            steps += delta.coerceAtLeast(0)
        }
        prefs.edit()
            .putFloat("steps_last_total", total)
            .putInt("steps_today", steps)
            .putString("steps_day", today)
            .apply()
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}
}
