package ai.shadow.companion

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AutoTradeRiskTest {
    @Test
    fun alertsAreLabeledLiveOrPaper() {
        val live = AutoTradeRisk.formatTradeAlert(true, true, "BUY", "BTCUSDT", 64000.0, "momentum")
        val paper = AutoTradeRisk.formatTradeAlert(
            live = false,
            background = true,
            side = "SELL",
            symbol = "SOLUSDT",
            price = 140.0,
            reason = "trail",
            entry = 138.0,
            exit = 140.0,
            pnlPct = 1.25,
            pnlUsd = 0.42
        )
        assertTrue(live.startsWith("SHADOW [LIVE] BG Trade: BUY BTCUSDT"))
        assertTrue(paper.startsWith("SHADOW [PAPER] BG Trade: SELL SOLUSDT"))
        assertTrue(paper.contains("Trailing SL"))
        assertTrue(AutoTradeRisk.formatMinBalance(4.129).contains("4.129"))
        assertTrue(AutoTradeRisk.formatMinBalance(4.129).contains("5.50"))
    }

    @Test
    fun buySizingBlocksDustBalances() {
        val low = AutoTradeRisk.sizeLiveBuy(50.0, 50.0, 4.129)
        assertFalse(low.ok)
        val sized = AutoTradeRisk.sizeLiveBuy(50.0, 50.0, 20.0)
        assertTrue(sized.ok)
        assertEquals(19.6, sized.quoteOrderQty, 0.001)
    }

    @Test
    fun breakEvenAndTrailArmAfterProfit() {
        val state = JSONObject()
            .put("sl", 1.6)
            .put("tp", 2.4)
            .put("trail", 0.7)
            .put("trailEnabled", true)
            .put("trailActivate", 1.2)
            .put("beTrigger", 0.8)
            .put("beOffset", 0.15)
        val pos = JSONObject()
            .put("side", "buy")
            .put("entry", 100.0)
            .put("peak", 100.0)
            .put("sl", 1.6)
            .put("tp", 2.4)
        AutoTradeRisk.updatePositionRisk(pos, 100.9, state)
        assertTrue(pos.optBoolean("beArmed"))
        val beHit = AutoTradeRisk.evaluateExit(pos, 100.1, state)
        assertTrue(beHit.close)
        assertEquals("be", beHit.reason)

        val trailPos = JSONObject()
            .put("side", "buy")
            .put("entry", 100.0)
            .put("peak", 100.0)
            .put("sl", 1.6)
            .put("tp", 2.4)
        AutoTradeRisk.updatePositionRisk(trailPos, 101.5, state)
        assertTrue(trailPos.optBoolean("trailArmed"))
        val trailHit = AutoTradeRisk.evaluateExit(trailPos, 100.7, state)
        assertTrue(trailHit.close)
        assertEquals("trail", trailHit.reason)
    }

    @Test
    fun selfTuneTightensWhenCalmAndWidensWhenVolatile() {
        val calm = (0 until 24).map { 100.0 + (it % 2) * 0.05 }
        val hot = (0 until 24).map { i -> 100.0 + (if (i % 2 == 0) 1.4 else -1.2) * i * 0.08 }
        val calmTune = AutoTradeRisk.autoTuneRisk(calm, 50, 0.2, true)
        val hotTune = AutoTradeRisk.autoTuneRisk(hot, 18, -2.4, true)
        assertEquals(1.5, calmTune.sl, 0.001)
        assertTrue(hotTune.sl >= 1.7)
        assertTrue(hotTune.cooldownHours >= 3.0)
    }

    @Test
    fun fallingKnifeIsBlocked() {
        val dump = (0 until 30).map { 100.0 - it * 0.8 }
        val blocked = AutoTradeRisk.trendAllowsBuy(dump, "momentum", true)
        assertFalse(blocked.ok)
        val up = (0 until 30).map { 100.0 + it * 0.4 }
        val allowed = AutoTradeRisk.trendAllowsBuy(up, "momentum", true)
        assertTrue(allowed.ok)
    }
}
