package ai.shadow.companion

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class GrowthEngineTest {
    @Test
    fun progressNeedsARealCurrentValue() {
        assertNull(GrowthEngine.progressPct(null, 60))
        assertEquals(50, GrowthEngine.progressPct(30, 60))
    }

    @Test
    fun streakBreaksWhenADayIsMissing() {
        assertEquals(3, GrowthEngine.streak(setOf("2027-01-01", "2026-12-31", "2026-12-30"), "2027-01-01", "2026-12-31"))
        assertEquals(0, GrowthEngine.streak(setOf("2026-12-30"), "2027-01-01", "2026-12-31"))
    }
}
