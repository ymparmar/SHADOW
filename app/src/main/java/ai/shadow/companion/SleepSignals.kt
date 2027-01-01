package ai.shadow.companion

import android.Manifest
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat
import com.google.android.gms.location.ActivityRecognition
import com.google.android.gms.location.ActivityTransition
import com.google.android.gms.location.ActivityTransitionRequest
import com.google.android.gms.location.ActivityTransitionResult
import com.google.android.gms.location.DetectedActivity
import com.google.android.gms.location.SleepSegmentEvent
import com.google.android.gms.location.SleepSegmentRequest
import org.json.JSONObject

object SleepSignals {
    const val SLEEP_ACTION = "ai.shadow.companion.SLEEP_SEGMENT"
    const val ACTIVITY_ACTION = "ai.shadow.companion.ACTIVITY_TRANSITION"

    fun register(context: Context) {
        if (Build.VERSION.SDK_INT < 29) return
        val granted = ContextCompat.checkSelfPermission(context, Manifest.permission.ACTIVITY_RECOGNITION) == PackageManager.PERMISSION_GRANTED
        if (!granted) return
        val app = context.applicationContext
        runCatching {
            ActivityRecognition.getClient(app).requestSleepSegmentUpdates(
                pending(app, SLEEP_ACTION, SleepApiReceiver::class.java, 71),
                SleepSegmentRequest.getDefaultSleepSegmentRequest()
            )
        }
        runCatching {
            val transitions = listOf(
                ActivityTransition.Builder().setActivityType(DetectedActivity.STILL).setActivityTransition(ActivityTransition.ACTIVITY_TRANSITION_ENTER).build(),
                ActivityTransition.Builder().setActivityType(DetectedActivity.STILL).setActivityTransition(ActivityTransition.ACTIVITY_TRANSITION_EXIT).build(),
                ActivityTransition.Builder().setActivityType(DetectedActivity.WALKING).setActivityTransition(ActivityTransition.ACTIVITY_TRANSITION_ENTER).build(),
                ActivityTransition.Builder().setActivityType(DetectedActivity.IN_VEHICLE).setActivityTransition(ActivityTransition.ACTIVITY_TRANSITION_ENTER).build()
            )
            ActivityRecognition.getClient(app).requestActivityTransitionUpdates(
                ActivityTransitionRequest(transitions),
                pending(app, ACTIVITY_ACTION, ActivityTransitionReceiver::class.java, 72)
            )
        }
    }

    fun cachedApiSleep(context: Context): SleepNight? {
        val raw = LifeStore.prefs(context).getString("sleep_api", "") ?: return null
        if (raw.isBlank()) return null
        return try {
            val json = JSONObject(raw)
            val status = json.optInt("status", SleepSegmentEvent.STATUS_NOT_DETECTED)
            if (status == SleepSegmentEvent.STATUS_NOT_DETECTED) return null
            val sleepAt = json.optLong("sleepAt")
            val wakeAt = json.optLong("wakeAt")
            if (sleepAt <= 0L || wakeAt <= sleepAt) return null
            val missing = status == SleepSegmentEvent.STATUS_MISSING_DATA
            SleepNight(
                day = IstCalendar.dayKey(wakeAt),
                sleepAt = sleepAt,
                wakeAt = wakeAt,
                durationMin = ((wakeAt - sleepAt) / 60000L).toInt(),
                estimated = true,
                corrected = false,
                confidence = if (missing) 62 else 80,
                source = "sleep_api",
                why = listOf(
                    if (missing) "Google Sleep API found a segment with some missing sensor data."
                    else "Google Sleep API segment from motion and ambient light."
                )
            )
        } catch (_: Exception) {
            null
        }
    }

    fun stillMinutes(context: Context): Int? {
        val since = LifeStore.prefs(context).getLong("still_since", 0L)
        if (since <= 0L) return null
        return ((System.currentTimeMillis() - since) / 60000L).toInt().coerceAtLeast(0)
    }

    fun stillDuringNight(context: Context): Boolean {
        val prefs = LifeStore.prefs(context)
        return prefs.getBoolean("still_night", false) || (stillMinutes(context) ?: 0) >= 180
    }

    private fun pending(context: Context, action: String, receiver: Class<*>, code: Int): PendingIntent {
        val intent = Intent(context, receiver).setAction(action)
        return PendingIntent.getBroadcast(
            context,
            code,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE
        )
    }
}

class SleepApiReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        if (intent == null || !SleepSegmentEvent.hasEvents(intent)) return
        val event = SleepSegmentEvent.extractEvents(intent).lastOrNull() ?: return
        val json = JSONObject()
            .put("status", event.status)
            .put("sleepAt", event.startTimeMillis)
            .put("wakeAt", event.endTimeMillis)
        LifeStore.prefs(context).edit().putString("sleep_api", json.toString()).apply()
    }
}

class ActivityTransitionReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        if (intent == null || !ActivityTransitionResult.hasResult(intent)) return
        val result = ActivityTransitionResult.extractResult(intent) ?: return
        val prefs = LifeStore.prefs(context).edit()
        for (event in result.transitionEvents) {
            if (event.activityType == DetectedActivity.STILL && event.transitionType == ActivityTransition.ACTIVITY_TRANSITION_ENTER) {
                prefs.putLong("still_since", System.currentTimeMillis())
                val hour = java.time.ZonedDateTime.now(IstCalendar.ZONE).hour
                if (hour >= 21 || hour <= 6) prefs.putBoolean("still_night", true)
            }
            if (event.activityType == DetectedActivity.STILL && event.transitionType == ActivityTransition.ACTIVITY_TRANSITION_EXIT) {
                prefs.putLong("still_since", 0L)
            }
            if (event.activityType != DetectedActivity.STILL) {
                prefs.putString("last_activity", event.activityType.toString())
                PiTelegram.deliver(context, "live", "Activity", "Activity changed.")
            }
        }
        prefs.apply()
    }
}
