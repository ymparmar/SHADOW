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
                return
            }
            last.put("departedAt", now)
            last.put("departedIst", IstCalendar.formatIst(now))
            last.put("durationMin", maxOf(1, ((now - last.optLong("arrivedAt")) / 60000L).toInt()))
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
        val next = JSONArray().put(row)
        val keep = minOf(rows.length(), 199)
        for (i in 0 until keep) next.put(rows.get(i))
        persist(context, next)
    }

    private fun persist(context: Context, rows: JSONArray) {
        prefs(context).edit().putString(KEY_ROWS, rows.toString()).apply()
    }
}
