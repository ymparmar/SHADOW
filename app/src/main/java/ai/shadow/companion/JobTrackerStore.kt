package ai.shadow.companion

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

object JobTrackerStore {
    private const val PREFS = "shadow_jobs_v87"
    private const val KEY = "apps"

    fun dump(context: Context): String = prefs(context).getString(KEY, "[]") ?: "[]"

    fun save(context: Context, raw: String) {
        val parsed = try { JSONArray(raw) } catch (_: Exception) { return }
        prefs(context).edit().putString(KEY, parsed.toString()).apply()
    }

    fun ingest(context: Context, title: String, body: String, at: Long) {
        val text = "$title $body"
        val company = extract(text, Regex("\\b(?:role|position)\\s+in\\s+(.+?)(?:\\s+has|\\s+was|\\.|$)", RegexOption.IGNORE_CASE))
            .ifBlank { extract(text, Regex("\\b(?:at|from|with)\\s+([A-Z][\\w&.\\- ]{1,60}?)(?:\\s+has|\\s+for|\\s+invited|\\.|$)")) }
        val role = extract(text, Regex("application for\\s+(.+?)\\s+role\\b", RegexOption.IGNORE_CASE))
            .ifBlank { extract(text, Regex("(?:interview|offer|shortlisted)\\s+(?:for|as)\\s+(.+?)(?:\\s+at|\\s+in|\\s+with|$)", RegexOption.IGNORE_CASE)) }
        val status = statusOf(text)
        val apps = try { JSONArray(dump(context)) } catch (_: Exception) { JSONArray() }
        val key = if (company.isNotBlank() && role.isNotBlank()) "${company.lowercase()}|${role.lowercase()}" else ""
        var found = -1
        if (key.isNotBlank()) {
            for (i in 0 until apps.length()) {
                if (apps.optJSONObject(i)?.optString("key") == key) found = i
            }
        }
        val update = JSONObject()
            .put("id", "job_${at}")
            .put("status", status)
            .put("title", title.take(120))
            .put("body", body.take(280))
            .put("at", at)
        if (found >= 0) {
            val row = apps.getJSONObject(found)
            val timeline = row.optJSONArray("timeline") ?: JSONArray()
            var duplicate = false
            for (i in 0 until timeline.length()) {
                val prev = timeline.optJSONObject(i) ?: continue
                if (prev.optString("title") == update.optString("title") && prev.optString("body") == update.optString("body")) duplicate = true
            }
            if (!duplicate) {
                val nextTimeline = JSONArray().put(update)
                for (i in 0 until minOf(timeline.length(), 39)) nextTimeline.put(timeline.get(i))
                row.put("timeline", nextTimeline)
            }
            row.put("status", status).put("updatedAt", at)
            apps.put(found, row)
        } else {
            val row = JSONObject()
                .put("id", "app_${at}")
                .put("key", key)
                .put("company", company.ifBlank { "Unknown" })
                .put("role", role.ifBlank { "Unknown" })
                .put("status", status)
                .put("source", "notification")
                .put("updatedAt", at)
                .put("timeline", JSONArray().put(update))
            val next = JSONArray().put(row)
            for (i in 0 until apps.length()) next.put(apps.get(i))
            prefs(context).edit().putString(KEY, next.toString()).apply()
            return
        }
        prefs(context).edit().putString(KEY, apps.toString()).apply()
    }

    private fun statusOf(text: String): String {
        val value = text.lowercase()
        return when {
            Regex("job offer|offer letter|extending a (?:job )?offer|नौकरी का ऑफर").containsMatchIn(value) -> "offer"
            Regex("interview|इंटरव्यू|साक्षात्कार").containsMatchIn(value) -> "interview"
            Regex("shortlisted|शॉर्टलिस्ट").containsMatchIn(value) -> "shortlisted"
            Regex("assessment").containsMatchIn(value) -> "assessment"
            Regex("rejected|rejection|not moving forward|unfortunately|अस्वीकार").containsMatchIn(value) -> "rejected"
            Regex("incomplete").containsMatchIn(value) -> "incomplete"
            Regex("recruiter|messaged you").containsMatchIn(value) -> "recruiter"
            Regex("submitted|received|applied|आवेदन").containsMatchIn(value) -> "applied"
            else -> "update"
        }
    }

    private fun extract(text: String, pattern: Regex): String {
        return pattern.find(text)?.groupValues?.getOrNull(1)?.trim()?.take(80).orEmpty()
    }

    private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
}
