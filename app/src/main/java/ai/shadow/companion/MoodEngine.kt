package ai.shadow.companion

data class MoodInput(
    val sleepMin: Int,
    val screenMin: Int,
    val socialShare: Double,
    val lateNightMin: Int,
    val places: Int,
    val notificationLoad: Int,
    val checkIn: Int? = null
)

data class MoodResult(
    val score: Int,
    val label: String,
    val why: List<String>,
    val medical: Boolean = false
)

object MoodEngine {
    fun score(input: MoodInput): MoodResult {
        var score = 62
        val why = mutableListOf<String>()
        when {
            input.sleepMin <= 0 -> why += "Sleep estimate is not ready yet."
            input.sleepMin < 360 -> {
                score -= 14
                why += "Estimated sleep was under 6 hours."
            }
            input.sleepMin >= 450 -> {
                score += 8
                why += "Estimated sleep was close to a full night."
            }
            else -> why += "Estimated sleep was a bit short."
        }
        if (input.screenMin >= 360) {
            score -= 10
            why += "Screen time today is high."
        } else if (input.screenMin in 1..180) {
            score += 4
            why += "Screen time today is moderate."
        }
        if (input.socialShare >= 0.35) {
            score -= 6
            why += "A large share of screen time is social apps."
        }
        if (input.lateNightMin >= 40) {
            score -= 8
            why += "Late-night phone use showed up after 11 PM."
        }
        if (input.places >= 3) {
            score += 4
            why += "You moved between several places today."
        } else if (input.places == 0) {
            why += "No place visits are logged yet."
        }
        if (input.notificationLoad >= 40) {
            score -= 5
            why += "Notification load is heavy."
        }
        if (input.checkIn != null) {
            score = ((score * 0.6) + (input.checkIn.coerceIn(1, 5) * 20 * 0.4)).toInt()
            why += "Your quick check-in adjusted this estimate."
        }
        score = score.coerceIn(8, 96)
        val label = when {
            score >= 75 -> "Steady"
            score >= 55 -> "Mixed"
            else -> "Low energy"
        }
        why += "This is an on-device estimate, not a medical reading."
        return MoodResult(score, label, why, medical = false)
    }

    fun patterns(weekendSleepHour: Int?, weekdaySleepHour: Int?, socialPeakHour: Int?, socialApp: String): List<String> {
        val rows = mutableListOf<String>()
        if (weekendSleepHour != null && weekdaySleepHour != null && nightHour(weekendSleepHour) > nightHour(weekdaySleepHour)) {
            rows += "You sleep later on weekends."
        }
        if (socialPeakHour != null && socialApp.isNotBlank()) {
            val end = (socialPeakHour + 2) % 24
            rows += "$socialApp peaks ${hourLabel(socialPeakHour)}-${hourLabel(end)}."
        }
        return rows
    }

    private fun nightHour(hour: Int): Int = if (hour < 12) hour + 24 else hour

    private fun hourLabel(hour: Int): String {
        val h = ((hour + 11) % 12) + 1
        val suffix = if (hour < 12) "AM" else "PM"
        return "$h $suffix"
    }
}
