package ai.shadow.companion

import org.junit.Assert.assertEquals
import org.junit.Test

class WhatsAppReplyEngineTest {
    private val on = WhatsAppConfig(enabled = true, mode = "away", rateLimitPerHour = 2)
    private val msg = WhatsAppMessage("k1", "com.whatsapp", "Rahul", "Kal milte hain", false, ist("2027-01-01T15:00:00"))

    @Test
    fun masterSwitchDefaultsOff() {
        val decision = WhatsAppReplyEngine.decide(msg, WhatsAppConfig(), emptySet(), emptyList())
        assertEquals("skip", decision.action)
        assertEquals("master switch off", decision.reason)
    }

    @Test
    fun skipsOtpDuplicateAndRateLimit() {
        val otp = msg.copy(key = "otp", text = "Your OTP is 448291. Do not share")
        assertEquals("otp or bank", WhatsAppReplyEngine.decide(otp, on, emptySet(), emptyList()).reason)
        assertEquals("duplicate", WhatsAppReplyEngine.decide(msg, on, setOf("k1"), emptyList()).reason)
        val limited = WhatsAppReplyEngine.decide(
            msg.copy(key = "k2"),
            on,
            emptySet(),
            listOf(msg.at - 10_000, msg.at - 20_000)
        )
        assertEquals("rate limit", limited.reason)
    }

    @Test
    fun groupsStayOffAndReelsUseConfiguredReply() {
        val group = msg.copy(key = "g1", isGroup = true, title = "Family")
        assertEquals("groups off", WhatsAppReplyEngine.decide(group, on, emptySet(), emptyList()).reason)
        val reel = msg.copy(key = "r1", text = "https://instagram.com/reel/abc")
        val decision = WhatsAppReplyEngine.decide(reel, on, emptySet(), emptyList())
        assertEquals("reply", decision.action)
        assertEquals("😂🔥", decision.reply)
    }

    @Test
    fun quietHoursSkipOvernight() {
        val night = msg.copy(at = ist("2027-01-01T23:30:00"))
        assertEquals("quiet hours", WhatsAppReplyEngine.decide(night, on, emptySet(), emptyList()).reason)
    }

    private fun ist(local: String): Long =
        java.time.LocalDateTime.parse(local).atZone(IstCalendar.ZONE).toInstant().toEpochMilli()
}
