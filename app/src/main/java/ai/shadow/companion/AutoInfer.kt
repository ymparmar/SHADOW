package ai.shadow.companion

data class MoodAuto(
    val score: Int,
    val label: String,
    val confidence: Int,
    val why: List<String>,
    val source: String = "heuristic"
)

data class InsightLine(
    val text: String,
    val confidence: Int,
    val why: String
)

object AutoInfer {
    fun chooseSleep(corrected: SleepNight?, health: SleepNight?, api: SleepNight?, heuristic: SleepNight?): SleepNight? {
        if (corrected != null) return corrected
        if (health != null) return health
        if (api != null) return api
        return heuristic
    }

    fun sleepFromSignals(events: List<LifeEvent>, stillDuringNight: Boolean, charging: Boolean): List<SleepNight> {
        return SleepEngine.infer(events).map { night ->
            if (night.corrected) return@map night
            var confidence = night.confidence
            val why = night.why.toMutableList()
            if (charging && why.none { it.contains("charging") }) {
                confidence += 12
                why += "Phone was charging during the night gap."
            }
            if (stillDuringNight) {
                confidence += 10
                why += "Activity recognition stayed still overnight."
            }
            night.copy(confidence = confidence.coerceAtMost(70), why = why)
        }
    }

    fun mood(
        sleepMin: Int?,
        screenMin: Int?,
        socialShare: Double?,
        lateNightMin: Int?,
        places: Int?,
        steps: Int?,
        sleepSource: String? = null,
        bedtimeSpreadMin: Int? = null,
        notificationLoad: Int? = null,
        loggedMood: Int? = null
    ): MoodAuto {
        if (loggedMood != null) {
            val mapped = if (loggedMood in 1..5) loggedMood * 20 else loggedMood.coerceIn(8, 96)
            return MoodAuto(
                score = mapped,
                label = "Logged by you",
                confidence = 100,
                why = listOf("Today's mood uses the check-in you entered. The phone estimate stays separate."),
                source = "user_log"
            )
        }
        val signals = listOf(sleepMin, screenMin, socialShare, lateNightMin, places, steps, bedtimeSpreadMin, notificationLoad).count { it != null }
        if (signals < 2) {
            return MoodAuto(0, "Collecting data", 0, listOf("Mood estimate needs at least two real signals."))
        }
        val base = MoodEngine.score(
            MoodInput(
                sleepMin = sleepMin ?: 0,
                screenMin = screenMin ?: 0,
                socialShare = socialShare ?: 0.0,
                lateNightMin = lateNightMin ?: 0,
                places = places ?: 0,
                notificationLoad = notificationLoad ?: 0
            )
        )
        var score = base.score
        val why = base.why.toMutableList()
        if (steps != null && steps < 1500) {
            score -= 4
            why += "Steps today are under 1500."
        } else if (steps != null && steps >= 6000) {
            score += 3
            why += "Steps today are at least 6000."
        }
        if (bedtimeSpreadMin != null && bedtimeSpreadMin >= 90) {
            score -= 4
            why += "Bedtime varied by ${bedtimeSpreadMin} min across recent nights."
        } else if (bedtimeSpreadMin != null) {
            why += "Bedtime stayed within ${bedtimeSpreadMin} min of the recent pattern."
        }
        val strongSleep = sleepSource == "health_connect" || sleepSource == "sleep_api"
        val cap = if (strongSleep) 80 else 70
        val confidence = ((signals / 8.0) * cap).toInt().coerceIn(20, cap)
        why += "Confidence $confidence% from $signals on-device signals. Not a medical reading."
        return MoodAuto(score.coerceIn(8, 96), base.label, confidence, why, source = sleepSource ?: "heuristic")
    }

    fun diary(
        places: List<String>,
        topApps: List<Pair<String, Int>>,
        focusMin: Int?,
        distractionMin: Int?
    ): String {
        if (places.isEmpty() && topApps.isEmpty()) return "Collecting data. Aaj ki kahani will appear after real phone use."
        val where = if (places.isEmpty()) "Jagah abhi record nahi hui." else "Aaj: ${places.take(4).joinToString(", ")}."
        val apps = if (topApps.isEmpty()) "" else " Top apps: ${topApps.take(3).joinToString { "${it.first} ${it.second}m" }}."
        val focus = if (focusMin == null || distractionMin == null) "" else " Focus ${focusMin}m, distraction ${distractionMin}m."
        return where + apps + focus
    }

    fun habits(clusters: List<PlaceCluster>, apps: List<Pair<String, Int>>): List<String> {
        val rows = mutableListOf<String>()
        clusters.filter { it.label == "Frequent" && it.visits >= 3 }.forEach {
            rows += "${it.name} visited ${it.visits} times. Confidence ${it.confidence}%."
        }
        clusters.filter { it.label == "Home" || it.label == "Work" }.forEach {
            rows += "${it.label} looks like ${it.name}. ${it.why} Confidence ${it.confidence}%."
        }
        apps.filter { it.second >= 30 && (it.first.contains("book", true) || it.first.contains("kindle", true)) }.forEach {
            rows += "Reading app ${it.first} for ${it.second} min."
        }
        return rows
    }

    fun suggestedGoals(habits: List<String>, sleepMin: Int?, socialMin: Int?, steps: Int? = null, stepMedian: Int? = null): List<String> {
        val goals = mutableListOf<String>()
        if (sleepMin != null && sleepMin < 420) {
            goals += "Sleep moved under 7 hours. Last estimate was ${sleepMin / 60}h ${sleepMin % 60}m. A useful target is the missing ${420 - sleepMin} min, starting from tonight's own bedtime."
        }
        if (socialMin != null && socialMin >= 90) {
            goals += "Social apps took ${socialMin} min. Tomorrow's cap can be ${socialMin - 30} min, 30 min under today's measured use."
        }
        if (steps != null && stepMedian != null && stepMedian > 0 && steps < stepMedian / 2) {
            goals += "Steps are ${steps}, under half of the recent median ${stepMedian}. A 10-minute walk is the smallest step back toward that median."
        }
        if (habits.isEmpty() && goals.isEmpty()) return emptyList()
        return goals
    }

    fun suggestions(
        sleepMin: Int?,
        lateNightMin: Int?,
        socialMin: Int?,
        topSocialApp: String?,
        steps: Int?,
        stepMedian: Int?,
        stillMin: Int?
    ): List<InsightLine> {
        val rows = mutableListOf<InsightLine>()
        if (lateNightMin != null && lateNightMin >= 30 && sleepMin != null && sleepMin < 420) {
            rows += InsightLine(
                "Phone use after 11 PM was ${lateNightMin} min, and sleep was ${sleepMin / 60}h ${sleepMin % 60}m. Put the phone down at the usual bedtime tonight.",
                68,
                "Bedtime screen use is associated with shorter sleep in adult and youth studies."
            )
        }
        if (steps != null && stepMedian != null && steps < stepMedian / 2 && (stillMin == null || stillMin >= 60)) {
            rows += InsightLine(
                "Steps are ${steps}, against a recent median of ${stepMedian}. A short walk before the usual evening screen time would close part of that gap.",
                60,
                "The comparison is with this phone's own recent step median."
            )
        }
        if (socialMin != null && socialMin >= 60 && !topSocialApp.isNullOrBlank()) {
            rows += InsightLine(
                "${topSocialApp} and other social apps took ${socialMin} min today.",
                64,
                "Minutes come from foreground usage events."
            )
        }
        return rows
    }

    fun nudge(screenMin: Int?, stillMin: Int?, lateNightMin: Int?, hour: Int): String? {
        if (hour >= 23 || hour < 7) return null
        if (lateNightMin != null && lateNightMin >= 40 && hour >= 22) {
            return "Phone use after 11 PM was ${lateNightMin} min last night. Stopping earlier tonight matches the sleep studies."
        }
        if (screenMin != null && screenMin >= 120) return "Screen time is already ${screenMin} min. A short break would help."
        if (stillMin != null && stillMin >= 90) return "Activity recognition has been still for about ${stillMin} min. A short walk would help."
        return null
    }

    fun bedtimeSpreadMin(nights: List<SleepNight>): Int? {
        val recent = nights.takeLast(7)
        if (recent.size < 3) return null
        val minutes = recent.map {
            val time = java.time.Instant.ofEpochMilli(it.sleepAt).atZone(IstCalendar.ZONE)
            val raw = time.hour * 60 + time.minute
            if (raw < 12 * 60) raw + 24 * 60 else raw
        }
        return (minutes.maxOrNull() ?: 0) - (minutes.minOrNull() ?: 0)
    }
}
