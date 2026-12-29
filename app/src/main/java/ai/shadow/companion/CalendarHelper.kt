package ai.shadow.companion

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.provider.CalendarContract
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar
import java.util.TimeZone

object CalendarHelper {
    fun hasPermission(context: Context): Boolean {
        return ContextCompat.checkSelfPermission(context, Manifest.permission.READ_CALENDAR) ==
            PackageManager.PERMISSION_GRANTED
    }

    fun snapshot(context: Context): JSONObject {
        val allowed = hasPermission(context)
        val json = JSONObject()
            .put("hasPermission", allowed)
            .put("source", "CalendarContract")
            .put("fetchedAt", System.currentTimeMillis())
        if (!allowed) {
            return json.put("events", JSONArray())
        }
        val zone = TimeZone.getTimeZone("Asia/Kolkata")
        val start = Calendar.getInstance(zone).apply {
            set(Calendar.HOUR_OF_DAY, 0)
            set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }.timeInMillis
        val end = start + 7L * 24 * 60 * 60 * 1000
        val events = JSONArray()
        val projection = arrayOf(
            CalendarContract.Instances.EVENT_ID,
            CalendarContract.Instances.TITLE,
            CalendarContract.Instances.BEGIN,
            CalendarContract.Instances.END,
            CalendarContract.Instances.EVENT_LOCATION,
            CalendarContract.Instances.ALL_DAY
        )
        try {
            CalendarContract.Instances.query(context.contentResolver, projection, start, end)?.use { cursor ->
                while (cursor.moveToNext() && events.length() < 40) {
                    val title = cursor.getString(1)?.trim().orEmpty()
                    if (title.isBlank()) continue
                    events.put(
                        JSONObject()
                            .put("id", cursor.getLong(0).toString())
                            .put("title", title)
                            .put("begin", cursor.getLong(2))
                            .put("end", cursor.getLong(3))
                            .put("location", cursor.getString(4).orEmpty())
                            .put("allDay", cursor.getInt(5) == 1)
                    )
                }
            }
        } catch (_: Exception) {
            // Permission can be revoked between the check and the query.
        }
        return json.put("events", events)
    }
}
