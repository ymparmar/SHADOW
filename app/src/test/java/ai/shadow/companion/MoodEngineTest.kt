package ai.shadow.companion

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class MoodEngineTest {
    @Test
    fun shortSleepAndLateNightLowerTheEstimate() {
        val low = MoodEngine.score(MoodInput(300, 420, 0.5, 70, 1, 50))
        val steady = MoodEngine.score(MoodInput(470, 120, 0.1, 0, 4, 8))
        assertTrue(low.score < steady.score)
        assertTrue(low.why.any { it.contains("6 hours") })
        assertFalse(low.medical)
        assertTrue(low.why.any { it.contains("not a medical") })
    }

    @Test
    fun checkInCalibratesAndPatternsStayPlain() {
        val calibrated = MoodEngine.score(MoodInput(400, 200, 0.2, 10, 2, 10, checkIn = 5))
        assertTrue(calibrated.why.any { it.contains("check-in") })
        val patterns = MoodEngine.patterns(1, 23, 23, "Instagram")
        assertTrue(patterns.any { it.contains("weekends") })
        assertTrue(patterns.any { it.contains("Instagram") })
    }
}
