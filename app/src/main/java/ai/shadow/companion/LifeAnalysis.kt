package ai.shadow.companion

object LifeAnalysis {
    fun ready(daysRecorded: Int, needed: Int = 3): Boolean = daysRecorded >= needed

    fun daysNeeded(daysRecorded: Int, needed: Int = 3): Int = (needed - daysRecorded).coerceAtLeast(0)

    fun topName(rows: List<Pair<String, Int>>): String? =
        rows.filter { it.second > 0 }.maxByOrNull { it.second }?.first

    fun sleepGapSuggestion(weekdaySleepMin: Int?): String? {
        if (weekdaySleepMin == null || weekdaySleepMin >= 450) return null
        val gap = 450 - weekdaySleepMin
        return "Sleep ${gap / 60}h ${gap % 60}m more on weekdays."
    }
}
