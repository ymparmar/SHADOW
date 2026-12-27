package ai.shadow.companion

import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

object IstCalendar {
    val ZONE: ZoneId = ZoneId.of("Asia/Kolkata")
    private val DAY = DateTimeFormatter.ISO_LOCAL_DATE
    private val MONTH = DateTimeFormatter.ofPattern("yyyy-MM")
    private val CLOCK = DateTimeFormatter.ofPattern("dd MMM yyyy, HH:mm")

    fun dayKey(instant: Instant = Instant.now()): String =
        instant.atZone(ZONE).toLocalDate().format(DAY)

    fun dayKey(epochMs: Long): String = dayKey(Instant.ofEpochMilli(epochMs))

    fun monthKey(instant: Instant = Instant.now()): String =
        instant.atZone(ZONE).format(MONTH)

    fun formatIst(epochMs: Long): String =
        Instant.ofEpochMilli(epochMs).atZone(ZONE).format(CLOCK) + " IST"

    fun millisUntilHourIst(hour: Int, minute: Int = 0, now: Instant = Instant.now()): Long {
        val zoned = now.atZone(ZONE)
        var next = zoned.withHour(hour).withMinute(minute).withSecond(0).withNano(0)
        if (!next.isAfter(zoned)) next = next.plusDays(1)
        return next.toInstant().toEpochMilli() - now.toEpochMilli()
    }
}
