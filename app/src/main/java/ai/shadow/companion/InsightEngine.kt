package ai.shadow.companion

data class InsightCard(val kind: String, val title: String, val why: String, val priority: String)

object InsightEngine {
    fun spend(today: Double?, usual: Double?): InsightCard? {
        if (today == null || usual == null || usual <= 0.0) return null
        val left = kotlin.math.round(usual - today).toInt()
        return if (left <= 0) {
            InsightCard("spend", "You are ₹${-left} over your usual daily spend.", "Today's logged expenses are already past the average of earlier days.", "high")
        } else {
            InsightCard("spend", "You can still spend ₹$left today within your usual pattern.", "Usual day is about ₹${usual.toInt()}. Today you have logged ₹${today.toInt()}.", "high")
        }
    }

    fun sleep(minutes: Int?): InsightCard? {
        if (minutes == null || minutes <= 0 || minutes >= 420) return null
        return InsightCard(
            "sleep",
            "You slept ${minutes / 60}h ${minutes % 60}m, take it easy and aim to sleep by 11:30 PM.",
            "This sleep time is an on-device estimate, not a medical reading.",
            "normal"
        )
    }

    fun bill(amount: Double?, daysUntil: Int?, service: String): InsightCard? {
        if (amount == null || amount <= 0.0 || daysUntil != 1) return null
        return InsightCard("bill", "Your bill of ₹${amount.toInt()} is due tomorrow.", "$service is on the phone watchlist.", "high")
    }
}

object AlertPriority {
    private val otp = Regex("""\b(otp|one[\s-]?time|verification code|do not share)\b""", RegexOption.IGNORE_CASE)

    fun decide(kind: String, text: String, quiet: Boolean, enabled: Boolean): String {
        if (otp.containsMatchIn(text)) return "skip"
        if (!enabled) return "skip"
        if (quiet) return "digest"
        if (kind == "money" || kind == "bill" || kind == "insight") return "heads-up"
        if (kind == "delivery" || kind == "calendar" || kind == "message") return "digest"
        return "skip"
    }
}
