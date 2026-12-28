package ai.shadow.companion

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class UpdateCheckerTest {
    @Test
    fun comparesSemanticVersions() {
        assertTrue(UpdateChecker.compareVersions("7.3.0", "7.2.0") > 0)
        assertTrue(UpdateChecker.compareVersions("7.3.1", "7.3.0") > 0)
        assertEquals(0, UpdateChecker.compareVersions("v7.3.0", "7.3.0"))
        assertTrue(UpdateChecker.compareVersions("7.2.9", "7.3.0") < 0)
    }
}
