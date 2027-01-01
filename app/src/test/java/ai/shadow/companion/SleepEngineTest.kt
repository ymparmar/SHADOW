package ai.shadow.companion

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class SleepEngineTest {
    @Test
    fun infersNightFromScreenOffAndMorningUnlock() {
        val sleep = ist("2027-01-01T23:10:00")
        val wake = ist("2027-01-02T07:05:00")
        val nights = SleepEngine.infer(
            listOf(
                LifeEvent("unlock", ist("2027-01-01T22:40:00")),
                LifeEvent("screen_off", sleep),
                LifeEvent("charge_on", sleep + 60_000),
                LifeEvent("unlock", wake)
            )
        )
        assertEquals(1, nights.size)
        assertEquals(sleep, nights[0].sleepAt)
        assertEquals(wake, nights[0].wakeAt)
        assertTrue(nights[0].durationMin >= 470)
        assertTrue(nights[0].estimated)
    }

    @Test
    fun correctionOverridesEstimate() {
        val day = "2027-01-02"
        val nights = SleepEngine.infer(
            listOf(
                LifeEvent("screen_off", ist("2027-01-01T23:10:00")),
                LifeEvent("unlock", ist("2027-01-02T07:05:00"))
            ),
            mapOf(day to (ist("2027-01-01T22:30:00") to ist("2027-01-02T06:40:00")))
        )
        assertEquals(1, nights.size)
        assertTrue(nights[0].corrected)
        assertEquals(ist("2027-01-01T22:30:00"), nights[0].sleepAt)
    }

    @Test
    fun briefNightCheckDoesNotEndSleep() {
        val sleep = ist("2027-01-01T23:10:00")
        val nights = SleepEngine.infer(
            listOf(
                LifeEvent("screen_off", sleep),
                LifeEvent("unlock", ist("2027-01-02T02:10:00")),
                LifeEvent("screen_off", ist("2027-01-02T02:13:00")),
                LifeEvent("unlock", ist("2027-01-02T07:05:00"))
            )
        )
        assertEquals(1, nights.size)
        assertEquals(ist("2027-01-02T07:05:00"), nights[0].wakeAt)
        assertTrue(nights[0].confidence > 0)
        assertTrue(nights[0].why.isNotEmpty())
    }

    @Test
    fun shortEveningGapIsNotSleep() {
        val nights = SleepEngine.infer(
            listOf(
                LifeEvent("screen_off", ist("2027-01-01T21:00:00")),
                LifeEvent("unlock", ist("2027-01-01T21:40:00"))
            )
        )
        assertTrue(nights.isEmpty())
    }

    private fun ist(local: String): Long =
        java.time.LocalDateTime.parse(local).atZone(IstCalendar.ZONE).toInstant().toEpochMilli()
}
