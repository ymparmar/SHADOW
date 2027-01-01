package ai.shadow.companion

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

object LocationStore {
    private const val PREFS = "shadow_timeline_v72"
    private const val KEY_ROWS = "rows"
    private const val KEY_ON = "enabled"
    private const val KEY_SHARE = "shared_text"

    fun prefs(context: Context) =
        context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun isEnabled(context: Context): Boolean = prefs(context).getBoolean(KEY_ON, false)

    fun setEnabled(context: Context, enabled: Boolean) {
        prefs(context).edit().putBoolean(KEY_ON, enabled).apply()
    }

    fun dump(context: Context): String = prefs(context).getString(KEY_ROWS, "[]") ?: "[]"

    fun saveShare(context: Context, text: String) {
        prefs(context).edit().putString(KEY_SHARE, text.take(500)).apply()
    }

    fun consumeShare(context: Context): String {
        val text = prefs(context).getString(KEY_SHARE, "") ?: ""
        prefs(context).edit().remove(KEY_SHARE).apply()
        return text
    }

    fun record(context: Context, lat: Double, lon: Double, place: String, city: String) {
        val rows = try {
            JSONArray(dump(context))
        } catch (_: Exception) {
            JSONArray()
        }
        val now = System.currentTimeMillis()
        val last = if (rows.length() > 0) rows.optJSONObject(0) else null
        if (last != null && last.optLong("departedAt", 0L) == 0L) {
            val same = kotlin.math.abs(last.optDouble("lat") - lat) < 0.0015 &&
                kotlin.math.abs(last.optDouble("lon") - lon) < 0.0015
            if (same) {
                last.put("durationMin", maxOf(1, ((now - last.optLong("arrivedAt")) / 60000L).toInt()))
                persist(context, rows)
                LifeStore.saveVisit(context, last)
                return
            }
            last.put("departedAt", now)
            last.put("departedIst", IstCalendar.formatIst(now))
            last.put("durationMin", maxOf(1, ((now - last.optLong("arrivedAt")) / 60000L).toInt()))
            LifeStore.saveVisit(context, last)
            PiTelegram.deliver(context, "live", "Left place", last.optString("label").ifBlank { last.optString("place") })
        }
        val row = JSONObject()
            .put("id", "plc_$now")
            .put("lat", lat)
            .put("lon", lon)
            .put("place", place)
            .put("city", city)
            .put("day", IstCalendar.dayKey(now))
            .put("arrivedAt", now)
            .put("arrivedIst", IstCalendar.formatIst(now))
            .put("departedAt", 0)
            .put("departedIst", "")
            .put("durationMin", 1)
            .put("label", placeLabel(context, lat, lon, now))
        LifeStore.saveVisit(context, row)
        PiTelegram.deliver(context, "live", "Arrived", row.optString("label").ifBlank { row.optString("place") })
        val next = JSONArray().put(row)
        val keep = minOf(rows.length(), 199)
        for (i in 0 until keep) next.put(rows.get(i))
        persist(context, next)
    }

    private fun placeLabel(context: Context, lat: Double, lon: Double, now: Long): String {
        val hour = java.time.Instant.ofEpochMilli(now).atZone(IstCalendar.ZONE).hour
        val rows = try { JSONArray(dump(context)) } catch (_: Exception) { JSONArray() }
        var homeScore = 0
        var workScore = 0
        for (i in 0 until rows.length()) {
            val row = rows.optJSONObject(i) ?: continue
            val same = kotlin.math.abs(row.optDouble("lat") - lat) < 0.002 && kotlin.math.abs(row.optDouble("lon") - lon) < 0.002
            if (!same) continue
            val arrivedHour = java.time.Instant.ofEpochMilli(row.optLong("arrivedAt")).atZone(IstCalendar.ZONE).hour
            val dwell = row.optInt("durationMin")
            if (arrivedHour >= 21 || arrivedHour <= 6) homeScore += dwell
            if (arrivedHour in 10..17) workScore += dwell
        }
        return when {
            hour >= 21 || hour <= 6 || homeScore >= 90 -> "home"
            hour in 10..17 || workScore >= 90 -> "work"
            else -> "other"
        }
    }

    private fun persist(context: Context, rows: JSONArray) {
        prefs(context).edit().putString(KEY_ROWS, rows.toString()).apply()
    }
}
