package ai.shadow.companion

import android.content.Context
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate

object HealthConnectReader {
    val permissions = setOf(
        HealthPermission.getReadPermission(StepsRecord::class),
        HealthPermission.getReadPermission(SleepSessionRecord::class)
    )

    fun available(context: Context): Boolean =
        HealthConnectClient.getSdkStatus(context) == HealthConnectClient.SDK_AVAILABLE

    fun refresh(context: Context) {
        if (!available(context)) {
            LifeStore.prefs(context).edit().putString("hc_status", "unavailable").apply()
            return
        }
        runBlocking {
            try {
                val client = HealthConnectClient.getOrCreate(context)
                val granted = client.permissionController.getGrantedPermissions()
                val prefs = LifeStore.prefs(context).edit()
                if (HealthPermission.getReadPermission(StepsRecord::class) in granted) {
                    val zone = IstCalendar.ZONE
                    val start = LocalDate.now(zone).atStartOfDay(zone).toInstant()
                    val steps = client.aggregate(
                        AggregateRequest(
                            metrics = setOf(StepsRecord.COUNT_TOTAL),
                            timeRangeFilter = TimeRangeFilter.between(start, Instant.now())
                        )
                    )[StepsRecord.COUNT_TOTAL]
                    if (steps != null) {
                        prefs.putInt("hc_steps", steps.toInt())
                        prefs.putString("hc_steps_day", IstCalendar.dayKey())
                    }
                }
                if (HealthPermission.getReadPermission(SleepSessionRecord::class) in granted) {
                    val end = Instant.now()
                    val start = end.minusSeconds(36L * 3600L)
                    val sessions = client.readRecords(
                        ReadRecordsRequest(
                            recordType = SleepSessionRecord::class,
                            timeRangeFilter = TimeRangeFilter.between(start, end)
                        )
                    ).records
                    val longest = sessions.maxByOrNull { it.endTime.toEpochMilli() - it.startTime.toEpochMilli() }
                    if (longest != null) {
                        val sleepAt = longest.startTime.toEpochMilli()
                        val wakeAt = longest.endTime.toEpochMilli()
                        prefs.putString(
                            "hc_sleep",
                            JSONObject()
                                .put("day", IstCalendar.dayKey(wakeAt))
                                .put("sleepAt", sleepAt)
                                .put("wakeAt", wakeAt)
                                .put("durationMin", ((wakeAt - sleepAt) / 60000L).toInt())
                                .put("stages", longest.stages.size)
                                .toString()
                        )
                    }
                }
                prefs.putString("hc_status", if (granted.containsAll(permissions)) "granted" else "partial")
                prefs.apply()
            } catch (_: Exception) {
                LifeStore.prefs(context).edit().putString("hc_status", "error").apply()
            }
        }
    }

    fun cachedSleep(context: Context): SleepNight? {
        val raw = LifeStore.prefs(context).getString("hc_sleep", "") ?: return null
        if (raw.isBlank()) return null
        return try {
            val json = JSONObject(raw)
            val day = json.optString("day")
            if (day != IstCalendar.dayKey() && day != IstCalendar.dayKey(System.currentTimeMillis() - 6L * 3600_000L)) {
                // Keep last night even if the wake day is yesterday morning relative to a late read.
            }
            SleepNight(
                day = day,
                sleepAt = json.optLong("sleepAt"),
                wakeAt = json.optLong("wakeAt"),
                durationMin = json.optInt("durationMin"),
                estimated = false,
                corrected = false,
                confidence = if (json.optInt("stages") > 0) 92 else 86,
                source = "health_connect",
                why = listOf("Health Connect sleep session, ${json.optInt("durationMin")} min.")
            )
        } catch (_: Exception) {
            null
        }
    }

    fun cachedSteps(context: Context): Int? {
        val prefs = LifeStore.prefs(context)
        if (prefs.getString("hc_steps_day", "") != IstCalendar.dayKey()) return null
        val steps = prefs.getInt("hc_steps", -1)
        return steps.takeIf { it >= 0 }
    }

    fun status(context: Context): String =
        LifeStore.prefs(context).getString("hc_status", "unknown") ?: "unknown"
}
