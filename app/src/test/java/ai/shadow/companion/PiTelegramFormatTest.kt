package ai.shadow.companion

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PiTelegramFormatTest {
    @Test
    fun formatterEscapesAndSkipsMissingScores() {
        assertEquals("A &lt; B &amp; C", PiTelegramFormat.escape("A < B & C"))
        assertEquals("collecting", PiTelegramFormat.scoreBar(null))
        val html = PiTelegramFormat.format(
            title = "Now",
            doing = "Office <visit>",
            scores = mapOf("sleep" to 70, "focus" to null),
            lines = listOf("Steps 1200")
        )
        assertTrue(html.contains("Office &lt;visit&gt;"))
        assertTrue(html.contains("Focus collecting"))
        assertFalse(html.contains("fake"))
    }

    @Test
    fun liveRateLimitAndRetryAfter() {
        val now = 1_000_000L
        assertFalse(PiTelegramFormat.allowLive(now, now - 60_000L, quiet = false, important = false))
        assertTrue(PiTelegramFormat.allowLive(now, now - 31 * 60_000L, quiet = false, important = false))
        assertFalse(PiTelegramFormat.allowLive(now, 0L, quiet = true, important = false))
        assertTrue(PiTelegramFormat.allowLive(now, 0L, quiet = true, important = true))
        assertEquals(7000L, PiTelegramFormat.retryDelayMs(0, 7))
        assertEquals(2000L, PiTelegramFormat.retryDelayMs(0, null))
        assertEquals("sleep", PiTelegramFormat.command("meri neend kaisi rahi"))
        assertEquals("now", PiTelegramFormat.command("/now"))
    }
}
