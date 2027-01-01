package ai.shadow.companion

object PiTelegramFormat {
    private val tokenRe = Regex("^\\d{6,12}:[A-Za-z0-9_-]{20,80}$")

    fun sanitizeToken(raw: String): String {
        val token = raw.trim()
        return if (tokenRe.matches(token)) token else ""
    }

    fun escape(text: String): String = text
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")

    fun scoreBar(score: Int?): String {
        if (score == null) return "collecting"
        val filled = ((score.coerceIn(0, 100) + 5) / 10).coerceIn(0, 10)
        return "▰".repeat(filled) + "▱".repeat(10 - filled) + " $score"
    }

    fun format(
        title: String,
        doing: String = "",
        should: String = "",
        scores: Map<String, Int?> = emptyMap(),
        lines: List<String> = emptyList(),
        collecting: String = ""
    ): String {
        val parts = mutableListOf("<b>${escape(title)}</b>")
        if (doing.isNotBlank()) parts += "📍 <b>Now</b>\n${escape(doing)}"
        if (should.isNotBlank()) parts += "➡️ <b>Next</b>\n${escape(should)}"
        if (scores.isNotEmpty()) {
            parts += listOf(
                "😴 Sleep ${scoreBar(scores["sleep"])}",
                "🎯 Focus ${scoreBar(scores["focus"])}",
                "🚶 Move ${scoreBar(scores["movement"])}",
                "⚖️ Balance ${scoreBar(scores["balance"])}"
            ).joinToString("\n")
        }
        val clean = lines.map { escape(it) }.filter { it.isNotBlank() }
        if (clean.isNotEmpty()) parts += clean.joinToString("\n")
        if (collecting.isNotBlank()) parts += "<i>${escape(collecting)}</i>"
        return parts.joinToString("\n\n").take(3500)
    }

    fun allowLive(now: Long, lastAt: Long, quiet: Boolean, important: Boolean, gapMs: Long = 30 * 60 * 1000L): Boolean {
        if (quiet && !important) return false
        if (!important && lastAt > 0L && now - lastAt < gapMs) return false
        return true
    }

    fun retryDelayMs(attempt: Int, retryAfterSec: Int?): Long {
        if (retryAfterSec != null && retryAfterSec > 0) return minOf(15 * 60 * 1000L, retryAfterSec * 1000L)
        val step = attempt.coerceIn(0, 8)
        return minOf(15 * 60 * 1000L, 2000L * (1L shl step))
    }

    fun command(text: String): String {
        val lower = text.trim().lowercase()
        if (lower == "/now" || lower == "/start") return "now"
        if (lower == "/today") return "today"
        if (lower == "/next") return "next"
        if (lower == "/week") return "week"
        if (lower.contains("neend") || lower.contains("sleep")) return "sleep"
        if (lower.contains("aaj") || lower.contains("today") || lower.contains("abhi kya")) return "today"
        if (lower.contains("next") || lower.contains("agla") || lower.contains("kya karun")) return "next"
        if (lower.contains("hafta") || lower.contains("week")) return "week"
        return ""
    }
}
