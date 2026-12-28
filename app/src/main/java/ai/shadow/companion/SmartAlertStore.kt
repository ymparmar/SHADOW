package ai.shadow.companion

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

object SmartAlertStore {
    private const val PREFS = "shadow_smart_alerts_v1"
    private const val KEY_ALERTS = "alerts"
    private const val KEY_BILLS = "bills"
    private const val KEY_TELEGRAM = "telegram_forward"
    private const val KEY_SEEN = "reminder_seen"

    fun prefs(context: Context) =
        context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun dumpAlerts(context: Context): String =
        prefs(context).getString(KEY_ALERTS, "[]") ?: "[]"

    fun dumpBills(context: Context): String =
        prefs(context).getString(KEY_BILLS, "[]") ?: "[]"

    fun telegramForwardEnabled(context: Context): Boolean =
        prefs(context).getBoolean(KEY_TELEGRAM, true)

    fun setTelegramForward(context: Context, enabled: Boolean) {
        prefs(context).edit().putBoolean(KEY_TELEGRAM, enabled).apply()
    }

    fun applyConfig(context: Context, raw: String) {
        val json = try {
            JSONObject(raw)
        } catch (_: Exception) {
            return
        }
        if (json.has("telegramForward")) {
            setTelegramForward(context, json.optBoolean("telegramForward", true))
        }
        if (json.has("bills")) {
            val bills = json.optJSONArray("bills") ?: JSONArray()
            prefs(context).edit().putString(KEY_BILLS, bills.toString()).apply()
        }
    }

    fun storeParsed(context: Context, parsed: SmartAlertParser.Parsed): JSONObject? {
        val existing = readArray(dumpAlerts(context))
        for (i in 0 until existing.length()) {
            val prev = existing.optJSONObject(i) ?: continue
            if (prev.optString("dedupeKey") == parsed.dedupeKey && prev.optString("status") != "dismissed") {
                return null
            }
        }
        val row = JSONObject()
            .put("id", "alert_${parsed.timestamp}_${parsed.dedupeKey.hashCode()}")
            .put("service", parsed.service)
            .put("category", parsed.category)
            .put("urgency", parsed.urgency)
            .put("amount", parsed.amount ?: "")
            .put("dueDate", parsed.dueDate ?: "")
            .put("title", parsed.title)
            .put("body", parsed.body)
            .put("sourcePackage", parsed.sourcePackage)
            .put("timestamp", parsed.timestamp)
            .put("dedupeKey", parsed.dedupeKey)
            .put("status", "open")
            .put("origin", "notification")
        val next = JSONArray().put(row)
        val keep = minOf(existing.length(), 199)
        for (i in 0 until keep) next.put(existing.get(i))
        prefs(context).edit().putString(KEY_ALERTS, next.toString()).apply()
        return row
    }

    fun storeReminder(context: Context, row: JSONObject): Boolean {
        val existing = readArray(dumpAlerts(context))
        val key = row.optString("dedupeKey")
        for (i in 0 until existing.length()) {
            val prev = existing.optJSONObject(i) ?: continue
            if (prev.optString("dedupeKey") == key) return false
        }
        val next = JSONArray().put(row)
        val keep = minOf(existing.length(), 199)
        for (i in 0 until keep) next.put(existing.get(i))
        prefs(context).edit().putString(KEY_ALERTS, next.toString()).apply()
        return true
    }

    fun markHandled(context: Context, id: String): Boolean = updateStatus(context, id, "handled")

    fun dismiss(context: Context, id: String): Boolean = updateStatus(context, id, "dismissed")

    fun reminderSeen(context: Context, key: String): Boolean {
        val seen = readArray(prefs(context).getString(KEY_SEEN, "[]") ?: "[]")
        for (i in 0 until seen.length()) {
            if (seen.optString(i) == key) return true
        }
        return false
    }

    fun markReminderSeen(context: Context, key: String) {
        val seen = readArray(prefs(context).getString(KEY_SEEN, "[]") ?: "[]")
        val next = JSONArray().put(key)
        val keep = minOf(seen.length(), 299)
        for (i in 0 until keep) next.put(seen.get(i))
        prefs(context).edit().putString(KEY_SEEN, next.toString()).apply()
    }

    private fun updateStatus(context: Context, id: String, status: String): Boolean {
        val existing = readArray(dumpAlerts(context))
        var changed = false
        for (i in 0 until existing.length()) {
            val row = existing.optJSONObject(i) ?: continue
            if (row.optString("id") == id) {
                row.put("status", status)
                changed = true
            }
        }
        if (changed) prefs(context).edit().putString(KEY_ALERTS, existing.toString()).apply()
        return changed
    }

    private fun readArray(raw: String): JSONArray {
        return try {
            JSONArray(raw)
        } catch (_: Exception) {
            JSONArray()
        }
    }
}
