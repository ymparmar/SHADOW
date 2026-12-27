package ai.shadow.companion

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class AutoTradeEngineTest {
    @Test
    fun refreshesEveryOpenPositionSymbolWhenSelectedPairChanges() {
        val positions = JSONArray().put(
            JSONObject()
                .put("symbol", "ETHUSDT")
                .put("side", "buy")
                .put("entry", 3000.0)
        )
        val symbols = AutoTradeEngine.symbolsToRefresh("BTCUSDT", positions)
        assertEquals(listOf("BTCUSDT", "ETHUSDT"), symbols)

        val fetched = mutableListOf<String>()
        val state = JSONObject()
            .put("pair", "BTCUSDT")
            .put("positions", positions)
            .put("lastPrices", JSONObject().put("ETHUSDT", 2500.0))

        val result = AutoTradeEngine.refreshMarketPrices(state, "BTCUSDT") { symbol ->
            fetched.add(symbol)
            when (symbol) {
                "BTCUSDT" -> AutoTradeHttp.MarketTick(price = 64000.0, closes = listOf(64000.0))
                "ETHUSDT" -> AutoTradeHttp.MarketTick(price = 3125.5, closes = listOf(3125.5))
                else -> error("unexpected $symbol")
            }
        }

        assertEquals(listOf("BTCUSDT", "ETHUSDT"), fetched)
        assertEquals(64000.0, result.selectedPrice, 0.001)
        assertTrue(result.freshSymbols.contains("ETHUSDT"))
        assertEquals(3125.5, state.getJSONObject("lastPrices").getDouble("ETHUSDT"), 0.001)
        assertEquals(64000.0, state.getJSONObject("lastPrices").getDouble("BTCUSDT"), 0.001)
    }

    @Test
    fun keepsRefreshingOpenEthEvenIfSelectedPairFetchFails() {
        val positions = JSONArray().put(JSONObject().put("symbol", "ETHUSDT"))
        val state = JSONObject().put("positions", positions)
        val fetched = mutableListOf<String>()
        val result = AutoTradeEngine.refreshMarketPrices(state, "BTCUSDT") { symbol ->
            fetched.add(symbol)
            if (symbol == "BTCUSDT") error("btc down")
            AutoTradeHttp.MarketTick(price = 3010.0, closes = emptyList())
        }
        assertEquals(listOf("BTCUSDT", "ETHUSDT"), fetched)
        assertEquals(0.0, result.selectedPrice, 0.0)
        assertTrue(result.freshSymbols.contains("ETHUSDT"))
        assertEquals(3010.0, state.getJSONObject("lastPrices").getDouble("ETHUSDT"), 0.001)
    }
}
