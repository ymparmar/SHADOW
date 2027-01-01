package ai.shadow.companion

object GrowthEngine {
    fun progressPct(current: Int?, target: Int): Int? {
        if (current == null || target <= 0) return null
        return ((current * 100) / target).coerceIn(0, 100)
    }

    fun streak(days: Set<String>, today: String, yesterday: String): Int {
        var cursor = if (today in days) today else if (yesterday in days) yesterday else return 0
        var count = 0
        while (cursor in days) {
            count += 1
            cursor = previousDay(cursor)
        }
        return count
    }

    private fun previousDay(day: String): String {
        val date = java.time.LocalDate.parse(day).minusDays(1)
        return date.toString()
    }
}
