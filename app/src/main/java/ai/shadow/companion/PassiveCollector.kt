package ai.shadow.companion

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.hardware.Sensor
import android.hardware.SensorManager
import android.media.AudioManager
import android.os.BatteryManager
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject

object PassiveCollector {
    fun snapshot(context: Context): JSONObject {
        val battery = context.getSystemService(BatteryManager::class.java)
        val charging = battery?.isCharging == true
        val level = battery?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY) ?: -1
        val audio = context.getSystemService(AudioManager::class.java)
        val sensorSteps = LifeStore.prefs(context).getInt("steps_today", -1)
        val healthSteps = HealthConnectReader.cachedSteps(context)
        val steps = healthSteps ?: sensorSteps
        val stepSource = when {
            healthSteps != null -> "health_connect"
            sensorSteps >= 0 -> "step_counter"
            else -> "none"
        }
        val activityGranted = ContextCompat.checkSelfPermission(context, Manifest.permission.ACTIVITY_RECOGNITION) == PackageManager.PERMISSION_GRANTED
        val calendar = CalendarHelper.snapshot(context)
        val todayEvents = JSONArray()
        val events = calendar.optJSONArray("events") ?: JSONArray()
        val day = IstCalendar.dayKey()
        for (i in 0 until events.length()) {
            val row = events.optJSONObject(i) ?: continue
            if (IstCalendar.dayKey(row.optLong("begin")) == day) todayEvents.put(row)
        }
        return JSONObject()
            .put("charging", charging)
            .put("battery", level)
            .put("mediaActive", audio?.isMusicActive == true)
            .put("steps", if (steps >= 0 && (healthSteps != null || activityGranted)) steps else JSONObject.NULL)
            .put("stepSource", stepSource)
            .put("activityPermission", activityGranted)
            .put("stepSensor", hasStepSensor(context))
            .put("stillMin", SleepSignals.stillMinutes(context) ?: JSONObject.NULL)
            .put("healthConnect", HealthConnectReader.status(context))
            .put("sleepApi", SleepSignals.cachedApiSleep(context)?.source ?: "none")
            .put("calendar", todayEvents)
            .put("notifications", notificationCounts(context))
            .put("collectedAt", System.currentTimeMillis())
    }

    fun noteNotification(context: Context, packageName: String) {
        if (packageName == context.packageName) return
        val prefs = LifeStore.prefs(context)
        val key = "note_" + IstCalendar.dayKey()
        val json = try { JSONObject(prefs.getString(key, "{}")) } catch (_: Exception) { JSONObject() }
        json.put(packageName, json.optInt(packageName) + 1)
        prefs.edit().putString(key, json.toString()).apply()
    }

    fun saveSteps(context: Context, steps: Int) {
        LifeStore.prefs(context).edit()
            .putInt("steps_today", steps)
            .putString("steps_day", IstCalendar.dayKey())
            .apply()
    }

    private fun notificationCounts(context: Context): JSONObject {
        val raw = LifeStore.prefs(context).getString("note_" + IstCalendar.dayKey(), "{}")
        return try { JSONObject(raw) } catch (_: Exception) { JSONObject() }
    }

    private fun hasStepSensor(context: Context): Boolean {
        val manager = context.getSystemService(SensorManager::class.java) ?: return false
        return manager.getDefaultSensor(Sensor.TYPE_STEP_COUNTER) != null
    }
}
