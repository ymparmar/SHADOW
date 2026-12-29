package ai.shadow.companion

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AutoTradeWatchTest {
    private fun openState(): JSONObject {
        val pos = JSONObject()
            .put("symbol", "BTCUSDT")
            .put("side", "buy")
            .put("entry", 48902.50)
            .put("qty", 0.001)
            .put("venue", "live")
        return JSONObject()
            .put("liveMode", true)
            .put("pair", "BTCUSDT")
            .put("lastPrice", 48700.0)
            .put("lastPrices", JSONObject().put("BTCUSDT", 48700.0))
            .put("positions", JSONArray().put(pos))
            .put("activeSl", 1.6)
            .put("activeTp", 2.4)
    }

    @Test
    fun holdHeartbeatIsLabeledAndUsesEntry() {
        val text = AutoTradeWatch.holdMessage(openState())
        assertTrue(text!!.startsWith("[LIVE] still holding BTC @ 48902.50"))
        assertTrue(text.contains("P&L"))
    }

    @Test
    fun holdHeartbeatWaitsFourHours() {
        val now = 1_000_000L
        assertTrue(AutoTradeWatch.shouldSendHold(openState(), 0L, now))
        assertFalse(AutoTradeWatch.shouldSendHold(openState(), now - 60_000L, now))
        assertTrue(AutoTradeWatch.shouldSendHold(openState(), now - AutoTradeWatch.HOLD_MS, now))
    }

    @Test
    fun staleScanIsThirtyMinutes() {
        val now = 2_000_000L
        assertTrue(AutoTradeWatch.isScanStale(0L, now))
        assertFalse(AutoTradeWatch.isScanStale(now - 10 * 60_000L, now))
        assertTrue(AutoTradeWatch.isScanStale(now - AutoTradeWatch.STALE_MS, now))
        assertTrue(AutoTradeWatch.staleMessage(true, now - AutoTradeWatch.STALE_MS, now).contains("[LIVE]"))
    }

    @Test
    fun riskLineShowsCurrentSlAndTp() {
        assertEquals("SL 1.60% · TP 2.40%", AutoTradeWatch.riskLine(openState()))
    }
}
