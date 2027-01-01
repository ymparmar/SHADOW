package ai.shadow.companion

data class LifeEvent(val kind: String, val at: Long)

data class SleepNight(
    val day: String,
    val sleepAt: Long,
    val wakeAt: Long,
    val durationMin: Int,
    val estimated: Boolean,
    val corrected: Boolean
)

object SleepEngine {
    private const val MIN_SLEEP_MS = 3L * 60L * 60L * 1000L
    private const val MAX_SLEEP_MS = 14L * 60L * 60L * 1000L

    fun infer(events: List<LifeEvent>, corrections: Map<String, Pair<Long, Long>> = emptyMap()): List<SleepNight> {
        val ordered = events.sortedBy { it.at }
        if (ordered.size < 2) return corrections.map { correctionNight(it.key, it.value) }
        val nights = mutableListOf<SleepNight>()
        var index = 0
        while (index < ordered.size - 1) {
            val start = ordered[index]
            if (!isQuietStart(start.kind)) {
                index += 1
                continue
            }
            var wake: LifeEvent? = null
            var cursor = index + 1
            while (cursor < ordered.size) {
                val next = ordered[cursor]
                if (isWake(next.kind)) {
                    wake = next
                    break
                }
                cursor += 1
            }
            if (wake != null) {
                val gap = wake.at - start.at
                val hour = istHour(start.at)
                val nightish = hour >= 20 || hour <= 3
                if (gap in MIN_SLEEP_MS..MAX_SLEEP_MS && nightish) {
                    val day = IstCalendar.dayKey(wake.at)
                    val corrected = corrections[day]
                    nights += if (corrected != null) {
                        correctionNight(day, corrected)
                    } else {
                        SleepNight(day, start.at, wake.at, (gap / 60000L).toInt(), estimated = true, corrected = false)
                    }
                    index = cursor
                    continue
                }
            }
            index += 1
        }
        for ((day, pair) in corrections) {
            if (nights.none { it.day == day }) nights += correctionNight(day, pair)
        }
        return nights.distinctBy { it.day }.sortedBy { it.day }
    }

    fun weekly(nights: List<SleepNight>): Map<String, Any> {
        if (nights.isEmpty()) {
            return mapOf("averageMin" to 0, "consistency" to 0, "nights" to 0)
        }
        val recent = nights.takeLast(7)
        val avg = recent.map { it.durationMin }.average()
        val variance = recent.map { (it.durationMin - avg) * (it.durationMin - avg) }.average()
        val spread = kotlin.math.sqrt(variance)
        val consistency = (100.0 - (spread / avg.coerceAtLeast(1.0)) * 100.0).coerceIn(0.0, 100.0)
        return mapOf(
            "averageMin" to avg.toInt(),
            "consistency" to consistency.toInt(),
            "nights" to recent.size
        )
    }

    private fun correctionNight(day: String, pair: Pair<Long, Long>): SleepNight {
        val duration = ((pair.second - pair.first) / 60000L).toInt().coerceAtLeast(0)
        return SleepNight(day, pair.first, pair.second, duration, estimated = false, corrected = true)
    }

    private fun isQuietStart(kind: String): Boolean =
        kind == "screen_off" || kind == "charge_on"

    private fun isWake(kind: String): Boolean =
        kind == "unlock" || kind == "screen_on"

    private fun istHour(at: Long): Int =
        java.time.Instant.ofEpochMilli(at).atZone(IstCalendar.ZONE).hour
}
