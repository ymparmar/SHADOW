package ai.shadow.companion

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

object ImportantInboxStore {
    private const val PREFS = "shadow_important_v83"
    private const val KEY = "items"
    private const val SENDERS = "senders"

    fun capture(context: Context, packageName: String, title: String, body: String, at: Long): JSONObject? {
        if (packageName == context.packageName) return null
        if (NoticeClassifier.looksLikeOtp("$title $body")) return null
        val sender = title.ifBlank { packageName }
        val count = bumpSender(context, sender)
        val classified = NoticeClassifier.classify(title, body, packageName, count)
        if (!classified.keep) return null
        val row = JSONObject()
            .put("id", "${packageName}_${at}_${classified.kind}")
            .put("kind", classified.kind)
            .put("title", classified.title)
            .put("body", classified.body)
            .put("reason", classified.reason)
            .put("packageName", packageName)
            .put("at", at)
        store(context, row)
        if (classified.kind == "job") {
            JobTrackerStore.ingest(context, classified.title, classified.body, at)
        } else {
            PiTelegram.deliver(context, "inbox", classified.title, classified.body, important = true)
        }
        return row
    }

    fun dump(context: Context): String = prefs(context).getString(KEY, "[]") ?: "[]"

    fun digest(context: Context): JSONObject {
        val items = try { JSONArray(dump(context)) } catch (_: Exception) { JSONArray() }
        val cutoff = System.currentTimeMillis() - 24L * 60 * 60 * 1000
        val recent = JSONArray()
        for (i in 0 until items.length()) {
            val row = items.optJSONObject(i) ?: continue
            if (row.optLong("at") >= cutoff && row.optString("kind") != "otp") recent.put(row)
        }
        val summary = if (recent.length() == 0) {
            "No important notifications were saved in the last day."
        } else {
            val latest = recent.optJSONObject(0)
            "${recent.length()} important items. Latest is ${latest?.optString("title").orEmpty()}."
        }
        return JSONObject().put("count", recent.length()).put("summary", summary).put("items", recent)
    }

    private fun store(context: Context, row: JSONObject) {
        val existing = try { JSONArray(dump(context)) } catch (_: Exception) { JSONArray() }
        val next = JSONArray().put(row)
        val keep = minOf(existing.length(), 79)
        for (i in 0 until keep) {
            val prev = existing.optJSONObject(i) ?: continue
            if (prev.optString("id") == row.optString("id")) continue
            next.put(prev)
        }
        prefs(context).edit().putString(KEY, next.toString()).apply()
    }

    private fun bumpSender(context: Context, sender: String): Int {
        val key = sender.trim().lowercase().take(80)
        if (key.isBlank()) return 0
        val map = try { JSONObject(prefs(context).getString(SENDERS, "{}")) } catch (_: Exception) { JSONObject() }
        val next = map.optInt(key, 0) + 1
        map.put(key, next)
        prefs(context).edit().putString(SENDERS, map.toString()).apply()
        return next
    }

    private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
}
