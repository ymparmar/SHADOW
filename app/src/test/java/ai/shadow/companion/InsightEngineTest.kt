package ai.shadow.companion

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class InsightEngineTest {
    @Test
    fun spendAndBillUseRealAmountsOnly() {
        val spend = InsightEngine.spend(200.0, 500.0)
        assertTrue(spend!!.title.contains("₹300"))
        assertNull(InsightEngine.spend(null, 500.0))
        val bill = InsightEngine.bill(650.0, 1, "Electricity")
        assertTrue(bill!!.title.contains("₹650"))
        assertNull(InsightEngine.bill(650.0, 3, "Electricity"))
    }

    @Test
    fun shortSleepIsAnEstimateCard() {
        val card = InsightEngine.sleep(310)
        assertTrue(card!!.title.contains("5h 10m"))
        assertTrue(card.why.contains("estimate"))
        assertNull(InsightEngine.sleep(480))
    }

    @Test
    fun notificationPrioritySkipsOtpAndRespectsQuietHours() {
        assertEquals("skip", AlertPriority.decide("money", "OTP 448291 do not share", false, true))
        assertEquals("heads-up", AlertPriority.decide("bill", "Electricity bill due", false, true))
        assertEquals("digest", AlertPriority.decide("bill", "Electricity bill due", true, true))
        assertEquals("skip", AlertPriority.decide("money", "Paid Rs 200", false, false))
        assertEquals("digest", AlertPriority.decide("delivery", "Out for delivery", false, true))
    }
}
