package ai.shadow.companion

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import org.json.JSONArray
import org.json.JSONObject

class LifeDb(context: Context) : SQLiteOpenHelper(context.applicationContext, "shadow_life_v84.db", null, 1) {
    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL("CREATE TABLE events (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT, at INTEGER, extra TEXT)")
        db.execSQL("CREATE TABLE visits (id TEXT PRIMARY KEY, day TEXT, place TEXT, city TEXT, label TEXT, lat REAL, lon REAL, arrived INTEGER, departed INTEGER, duration INTEGER)")
        db.execSQL("CREATE TABLE usage_rows (id INTEGER PRIMARY KEY AUTOINCREMENT, day TEXT, payload TEXT, at INTEGER)")
        db.execSQL("CREATE TABLE sleep_fix (day TEXT PRIMARY KEY, sleep_at INTEGER, wake_at INTEGER)")
        db.execSQL("CREATE TABLE checkins (day TEXT PRIMARY KEY, score INTEGER, at INTEGER)")
        db.execSQL("CREATE TABLE reply_log (id TEXT PRIMARY KEY, contact TEXT, incoming TEXT, reply TEXT, mode TEXT, at INTEGER, status TEXT)")
        db.execSQL("CREATE TABLE seen (msg_key TEXT PRIMARY KEY, at INTEGER)")
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {}
}

object LifeStore {
    private fun db(context: Context) = LifeDb(context).writableDatabase

    fun addEvent(context: Context, kind: String, at: Long = System.currentTimeMillis(), extra: String = "") {
        if (!sourceOn(context, sourceFor(kind))) return
        val values = ContentValues().apply {
            put("kind", kind)
            put("at", at)
            put("extra", extra.take(180))
        }
        db(context).insert("events", null, values)
        trim(context, "events", 4000)
    }

    fun events(context: Context, since: Long): List<LifeEvent> {
        val rows = mutableListOf<LifeEvent>()
        db(context).rawQuery("SELECT kind, at FROM events WHERE at >= ? ORDER BY at ASC", arrayOf(since.toString())).use { cursor ->
            while (cursor.moveToNext()) rows += LifeEvent(cursor.getString(0), cursor.getLong(1))
        }
        return rows
    }

    fun saveVisit(context: Context, row: JSONObject) {
        if (!sourceOn(context, "location")) return
        val values = ContentValues().apply {
            put("id", row.optString("id"))
            put("day", row.optString("day"))
            put("place", row.optString("place"))
            put("city", row.optString("city"))
            put("label", row.optString("label"))
            put("lat", row.optDouble("lat"))
            put("lon", row.optDouble("lon"))
            put("arrived", row.optLong("arrivedAt"))
            put("departed", row.optLong("departedAt"))
            put("duration", row.optInt("durationMin"))
        }
        db(context).insertWithOnConflict("visits", null, values, SQLiteDatabase.CONFLICT_REPLACE)
    }

    fun visits(context: Context, day: String? = null): JSONArray {
        val sql = if (day == null) "SELECT id, day, place, city, label, lat, lon, arrived, departed, duration FROM visits ORDER BY arrived DESC LIMIT 80"
        else "SELECT id, day, place, city, label, lat, lon, arrived, departed, duration FROM visits WHERE day = ? ORDER BY arrived ASC"
        val args = if (day == null) null else arrayOf(day)
        val rows = JSONArray()
        db(context).rawQuery(sql, args).use { cursor ->
            while (cursor.moveToNext()) {
                rows.put(
                    JSONObject()
                        .put("id", cursor.getString(0))
                        .put("day", cursor.getString(1))
                        .put("place", cursor.getString(2))
                        .put("city", cursor.getString(3))
                        .put("label", cursor.getString(4))
                        .put("lat", cursor.getDouble(5))
                        .put("lon", cursor.getDouble(6))
                        .put("arrivedAt", cursor.getLong(7))
                        .put("arrivedIst", IstCalendar.formatIst(cursor.getLong(7)))
                        .put("departedAt", cursor.getLong(8))
                        .put("durationMin", cursor.getInt(9))
                )
            }
        }
        return rows
    }

    fun saveUsage(context: Context, day: String, payload: JSONObject) {
        if (!sourceOn(context, "usage")) return
        val values = ContentValues().apply {
            put("day", day)
            put("payload", payload.toString())
            put("at", System.currentTimeMillis())
        }
        db(context).insert("usage_rows", null, values)
    }

    fun usageHistory(context: Context, days: Int = 7): JSONArray {
        val rows = JSONArray()
        val seen = mutableSetOf<String>()
        db(context).rawQuery(
            "SELECT day, payload FROM usage_rows ORDER BY at DESC LIMIT 40",
            null
        ).use { cursor ->
            while (cursor.moveToNext() && seen.size < days) {
                val day = cursor.getString(0)
                if (!seen.add(day)) continue
                val payload = runCatching { JSONObject(cursor.getString(1)) }.getOrNull() ?: continue
                rows.put(JSONObject().put("day", day).put("minutes", payload.optInt("todayMin")))
            }
        }
        return rows
    }

    fun latestUsage(context: Context, day: String): JSONObject? {
        db(context).rawQuery(
            "SELECT payload FROM usage_rows WHERE day = ? ORDER BY at DESC LIMIT 1",
            arrayOf(day)
        ).use { cursor ->
            if (!cursor.moveToFirst()) return null
            return runCatching { JSONObject(cursor.getString(0)) }.getOrNull()
        }
    }

    fun correctSleep(context: Context, day: String, sleepAt: Long, wakeAt: Long) {
        val values = ContentValues().apply {
            put("day", day)
            put("sleep_at", sleepAt)
            put("wake_at", wakeAt)
        }
        db(context).insertWithOnConflict("sleep_fix", null, values, SQLiteDatabase.CONFLICT_REPLACE)
    }

    fun corrections(context: Context): Map<String, Pair<Long, Long>> {
        val map = mutableMapOf<String, Pair<Long, Long>>()
        db(context).rawQuery("SELECT day, sleep_at, wake_at FROM sleep_fix", null).use { cursor ->
            while (cursor.moveToNext()) map[cursor.getString(0)] = cursor.getLong(1) to cursor.getLong(2)
        }
        return map
    }

    fun checkIn(context: Context, day: String, score: Int) {
        val values = ContentValues().apply {
            put("day", day)
            put("score", score.coerceIn(1, 5))
            put("at", System.currentTimeMillis())
        }
        db(context).insertWithOnConflict("checkins", null, values, SQLiteDatabase.CONFLICT_REPLACE)
    }

    fun checkInScore(context: Context, day: String): Int? {
        db(context).rawQuery("SELECT score FROM checkins WHERE day = ?", arrayOf(day)).use { cursor ->
            if (!cursor.moveToFirst()) return null
            return cursor.getInt(0)
        }
    }

    fun rememberMessage(context: Context, key: String): Boolean {
        val exists = db(context).rawQuery("SELECT msg_key FROM seen WHERE msg_key = ?", arrayOf(key)).use { it.moveToFirst() }
        if (exists) return false
        val values = ContentValues().apply {
            put("msg_key", key)
            put("at", System.currentTimeMillis())
        }
        db(context).insert("seen", null, values)
        return true
    }

    fun seenKeys(context: Context): Set<String> {
        val keys = mutableSetOf<String>()
        db(context).rawQuery("SELECT msg_key FROM seen ORDER BY at DESC LIMIT 400", null).use { cursor ->
            while (cursor.moveToNext()) keys += cursor.getString(0)
        }
        return keys
    }

    fun logReply(context: Context, row: JSONObject) {
        val values = ContentValues().apply {
            put("id", row.optString("id"))
            put("contact", row.optString("contact"))
            put("incoming", row.optString("incoming").take(280))
            put("reply", row.optString("reply").take(280))
            put("mode", row.optString("mode"))
            put("at", row.optLong("at"))
            put("status", row.optString("status"))
        }
        db(context).insertWithOnConflict("reply_log", null, values, SQLiteDatabase.CONFLICT_REPLACE)
    }

    fun replyLog(context: Context): JSONArray {
        val rows = JSONArray()
        db(context).rawQuery(
            "SELECT id, contact, incoming, reply, mode, at, status FROM reply_log ORDER BY at DESC LIMIT 80",
            null
        ).use { cursor ->
            while (cursor.moveToNext()) {
                rows.put(
                    JSONObject()
                        .put("id", cursor.getString(0))
                        .put("contact", cursor.getString(1))
                        .put("incoming", cursor.getString(2))
                        .put("reply", cursor.getString(3))
                        .put("mode", cursor.getString(4))
                        .put("at", cursor.getLong(5))
                        .put("status", cursor.getString(6))
                )
            }
        }
        return rows
    }

    fun sentTimes(context: Context): List<Long> {
        val times = mutableListOf<Long>()
        db(context).rawQuery("SELECT at FROM reply_log WHERE status = 'sent' ORDER BY at DESC LIMIT 40", null).use { cursor ->
            while (cursor.moveToNext()) times += cursor.getLong(0)
        }
        return times
    }

    fun exportJson(context: Context): String {
        return JSONObject()
            .put("visits", visits(context))
            .put("replies", replyLog(context))
            .put("usage", latestUsage(context, IstCalendar.dayKey()) ?: JSONObject())
            .put("exportedAt", System.currentTimeMillis())
            .toString()
    }

    fun deleteAll(context: Context) {
        val database = db(context)
        listOf("events", "visits", "usage_rows", "sleep_fix", "checkins", "reply_log", "seen").forEach {
            database.delete(it, null, null)
        }
    }

    fun sourceOn(context: Context, source: String): Boolean =
        prefs(context).getBoolean("source_$source", source != "whatsapp")

    fun setSource(context: Context, source: String, on: Boolean) {
        prefs(context).edit().putBoolean("source_$source", on).apply()
    }

    fun prefs(context: Context) =
        context.applicationContext.getSharedPreferences("shadow_life_cfg_v84", Context.MODE_PRIVATE)

    private fun sourceFor(kind: String): String = when (kind) {
        "screen_on", "screen_off", "unlock", "charge_on", "charge_off" -> "sleep"
        else -> "usage"
    }

    private fun trim(context: Context, table: String, keep: Int) {
        db(context).execSQL(
            "DELETE FROM $table WHERE id NOT IN (SELECT id FROM $table ORDER BY id DESC LIMIT $keep)"
        )
    }
}
