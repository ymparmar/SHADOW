package ai.shadow.companion

data class WhatsAppMessage(
    val key: String,
    val packageName: String,
    val title: String,
    val text: String,
    val isGroup: Boolean,
    val at: Long
)

data class WhatsAppConfig(
    val enabled: Boolean = false,
    val mode: String = "suggest",
    val allowlist: List<String> = emptyList(),
    val blocklist: List<String> = emptyList(),
    val groupsEnabled: Boolean = false,
    val quietStartHour: Int = 23,
    val quietEndHour: Int = 7,
    val rateLimitPerHour: Int = 6,
    val reelReply: String = "😂🔥",
    val awayTemplate: String = "Abhi busy hoon, thodi der mein reply karta/karti hoon."
)

data class WhatsAppDecision(
    val action: String,
    val reason: String,
    val reply: String = ""
)

object WhatsAppReplyEngine {
    private val packages = setOf("com.whatsapp", "com.whatsapp.w4b")
    private val otp = Regex("""\b(otp|one[- ]time|verification code|do not share|bank|upi pin|cvv)\b""", RegexOption.IGNORE_CASE)
    private val reel = Regex("""(instagram\.com/(reel|p)/|youtube\.com/shorts/|youtu\.be/)""", RegexOption.IGNORE_CASE)

    fun decide(
        message: WhatsAppMessage,
        config: WhatsAppConfig,
        seenKeys: Set<String>,
        sentAt: List<Long>,
        now: Long = message.at
    ): WhatsAppDecision {
        if (!config.enabled) return WhatsAppDecision("skip", "master switch off")
        if (message.packageName !in packages) return WhatsAppDecision("skip", "not whatsapp")
        if (message.key in seenKeys) return WhatsAppDecision("skip", "duplicate")
        if (message.isGroup && !config.groupsEnabled) return WhatsAppDecision("skip", "groups off")
        val who = message.title.trim().lowercase()
        if (config.blocklist.any { who.contains(it.trim().lowercase()) && it.isNotBlank() }) {
            return WhatsAppDecision("skip", "blocked")
        }
        if (config.allowlist.isNotEmpty() && config.allowlist.none { who.contains(it.trim().lowercase()) && it.isNotBlank() }) {
            return WhatsAppDecision("skip", "not on allowlist")
        }
        if (otp.containsMatchIn(message.text) || otp.containsMatchIn(message.title)) {
            return WhatsAppDecision("skip", "otp or bank")
        }
        if (inQuietHours(now, config.quietStartHour, config.quietEndHour)) {
            return WhatsAppDecision("skip", "quiet hours")
        }
        val hourAgo = now - 60L * 60L * 1000L
        if (sentAt.count { it >= hourAgo } >= config.rateLimitPerHour.coerceAtLeast(1)) {
            return WhatsAppDecision("skip", "rate limit")
        }
        val reply = when {
            reel.containsMatchIn(message.text) -> config.reelReply.ifBlank { "😂🔥" }
            config.mode == "away" -> config.awayTemplate
            config.mode == "smart" -> "Hinglish reply pending"
            else -> config.awayTemplate
        }
        val action = if (config.mode == "suggest") "suggest" else "reply"
        return WhatsAppDecision(action, if (reel.containsMatchIn(message.text)) "reel link" else config.mode, reply)
    }

    fun inQuietHours(now: Long, startHour: Int, endHour: Int): Boolean {
        val hour = java.time.Instant.ofEpochMilli(now).atZone(IstCalendar.ZONE).hour
        return if (startHour == endHour) false
        else if (startHour < endHour) hour in startHour until endHour
        else hour >= startHour || hour < endHour
    }
}
