package ai.shadow.companion

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

object JobTrackerStore {
    private const val PREFS = "shadow_jobs_v87"
    private const val KEY = "apps"
    private const val META = "meta"

    fun dump(context: Context): String = prefs(context).getString(KEY, "[]") ?: "[]"

    fun dumpMeta(context: Context): String = prefs(context).getString(META, "{\"imported\":[],\"dismissed\":[]}") ?: "{\"imported\":[],\"dismissed\":[]}"

    fun save(context: Context, raw: String) {
        val parsed = try { JSONArray(raw) } catch (_: Exception) { return }
        prefs(context).edit().putString(KEY, parsed.toString()).apply()
    }

    fun saveMeta(context: Context, raw: String) {
        val parsed = try { JSONObject(raw) } catch (_: Exception) { return }
        prefs(context).edit().putString(META, parsed.toString()).apply()
    }

    fun ingest(context: Context, title: String, body: String, at: Long) {
        val parsed = JobNoticeParser.parse(title, body) ?: return
        val fingerprint = "text:${title.trim()}|${body.trim()}"
        val meta = try { JSONObject(dumpMeta(context)) } catch (_: Exception) { JSONObject() }
        val dismissed = meta.optJSONArray("dismissed") ?: JSONArray()
        for (i in 0 until dismissed.length()) {
            if (dismissed.optString(i) == fingerprint) return
        }
        val apps = try { JSONArray(dump(context)) } catch (_: Exception) { JSONArray() }
        if (alreadySeen(apps, title, body, fingerprint)) return
        val company = parsed.company
        val role = parsed.role
        val key = if (company.isNotBlank() && role.isNotBlank()) "${company.lowercase()}|${role.lowercase()}" else ""
        var found = -1
        if (key.isNotBlank()) {
            for (i in 0 until apps.length()) {
                if (apps.optJSONObject(i)?.optString("key") == key) found = i
            }
        } else {
            for (i in 0 until apps.length()) {
                val row = apps.optJSONObject(i) ?: continue
                if (row.optString("key").isBlank() && timelineContains(row, title, body)) found = i
            }
        }
        val update = JSONObject()
            .put("id", "job_${at}")
            .put("fingerprint", fingerprint)
            .put("status", parsed.status)
            .put("title", title.take(120))
            .put("body", body.take(280))
            .put("at", at)
        if (found >= 0) {
            val row = apps.getJSONObject(found)
            val timeline = row.optJSONArray("timeline") ?: JSONArray()
            val nextTimeline = JSONArray().put(update)
            for (i in 0 until minOf(timeline.length(), 39)) nextTimeline.put(timeline.get(i))
            row.put("timeline", nextTimeline)
            if (!row.optBoolean("manual")) row.put("status", parsed.status)
            row.put("updatedAt", at)
            apps.put(found, row)
        } else {
            val row = JSONObject()
                .put("id", "app_${at}")
                .put("key", key)
                .put("company", company.ifBlank { "Unknown" })
                .put("role", role.ifBlank { "Unknown" })
                .put("status", parsed.status)
                .put("source", "notification")
                .put("updatedAt", at)
                .put("timeline", JSONArray().put(update))
            val next = JSONArray().put(row)
            for (i in 0 until apps.length()) next.put(apps.get(i))
            prefs(context).edit().putString(KEY, next.toString()).apply()
            rememberImported(context, fingerprint)
            return
        }
        prefs(context).edit().putString(KEY, apps.toString()).apply()
        rememberImported(context, fingerprint)
    }

    private fun alreadySeen(apps: JSONArray, title: String, body: String, fingerprint: String): Boolean {
        for (i in 0 until apps.length()) {
            val row = apps.optJSONObject(i) ?: continue
            val timeline = row.optJSONArray("timeline") ?: continue
            for (j in 0 until timeline.length()) {
                val item = timeline.optJSONObject(j) ?: continue
                if (item.optString("fingerprint") == fingerprint) return true
                if (item.optString("title") == title.take(120) && item.optString("body") == body.take(280)) return true
            }
        }
        return false
    }

    private fun timelineContains(row: JSONObject, title: String, body: String): Boolean {
        val timeline = row.optJSONArray("timeline") ?: return false
        for (i in 0 until timeline.length()) {
            val item = timeline.optJSONObject(i) ?: continue
            if (item.optString("title") == title.take(120) && item.optString("body") == body.take(280)) return true
        }
        return false
    }

    private fun rememberImported(context: Context, fingerprint: String) {
        val meta = try { JSONObject(dumpMeta(context)) } catch (_: Exception) { JSONObject() }
        val imported = meta.optJSONArray("imported") ?: JSONArray()
        imported.put(fingerprint)
        meta.put("imported", imported)
        if (!meta.has("dismissed")) meta.put("dismissed", JSONArray())
        prefs(context).edit().putString(META, meta.toString()).apply()
    }

    private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
}
