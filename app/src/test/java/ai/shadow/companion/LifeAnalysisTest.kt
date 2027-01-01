package ai.shadow.companion

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class LifeAnalysisTest {
    @Test
    fun waitsForRealDays() {
        assertFalse(LifeAnalysis.ready(1))
        assertEquals(2, LifeAnalysis.daysNeeded(1))
        assertTrue(LifeAnalysis.ready(3))
    }

    @Test
    fun ranksOnlyPositiveRealRows() {
        assertEquals("Instagram", LifeAnalysis.topName(listOf("Books" to 10, "Instagram" to 160)))
        assertNull(LifeAnalysis.topName(listOf("Books" to 0)))
        assertEquals("Sleep 1h 20m more on weekdays.", LifeAnalysis.sleepGapSuggestion(370))
        assertNull(LifeAnalysis.sleepGapSuggestion(460))
    }
}
