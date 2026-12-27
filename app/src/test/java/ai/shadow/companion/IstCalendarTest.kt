package ai.shadow.companion

import org.junit.Assert.assertEquals
import org.junit.Test
import java.time.Instant

class IstCalendarTest {
    @Test
    fun dayKeyAtOneAmIstUsesIndianCalendarDate() {
        // 01:00 IST on 27 Dec 2026 is 19:30 UTC on 26 Dec 2026.
        val instant = Instant.parse("2026-12-26T19:30:00Z")
        assertEquals("2026-12-27", IstCalendar.dayKey(instant))
        assertEquals("2026-12", IstCalendar.monthKey(instant))
    }

    @Test
    fun dayKeyJustBeforeIstMidnightStaysOnPreviousIndianDay() {
        val instant = Instant.parse("2026-12-26T18:29:00Z")
        assertEquals("2026-12-26", IstCalendar.dayKey(instant))
    }
}
