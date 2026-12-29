package ai.shadow.companion

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate

class BillReminderEngineTest {
    @Test
    fun firesThreeDayOneDayDueAndOverdueMilestones() {
        val bills = JSONArray()
            .put(JSONObject().put("id", "vi").put("service", "Vi Postpaid").put("amount", "₹650.18").put("dueDate", "2026-12-31").put("category", "bill"))
            .put(JSONObject().put("id", "x").put("service", "X Premium").put("amount", "₹3399").put("dueDate", "2026-12-29").put("category", "subscription"))
            .put(JSONObject().put("id", "emi").put("service", "HDFC EMI").put("amount", "₹12000").put("dueDate", "2026-12-28").put("category", "emi"))
            .put(JSONObject().put("id", "card").put("service", "SBI Card").put("amount", "₹8400").put("dueDate", "2026-12-20").put("category", "card"))
            .put(JSONObject().put("id", "later").put("service", "Netflix").put("dueDate", "2027-01-20").put("category", "subscription"))
        val hits = BillReminderEngine.dueHits(bills.toString(), LocalDate.of(2026, 12, 28))
        assertEquals(4, hits.size)
        assertEquals("3d", hits.first { it.billId == "vi" }.milestone)
        assertEquals("1d", hits.first { it.billId == "x" }.milestone)
        assertEquals("due", hits.first { it.billId == "emi" }.milestone)
        assertEquals("overdue", hits.first { it.billId == "card" }.milestone)
        assertTrue(hits.none { it.billId == "later" })
    }

    @Test
    fun skipsHandledBills() {
        val bills = JSONArray().put(
            JSONObject()
                .put("id", "vi")
                .put("service", "Vi Postpaid")
                .put("dueDate", "2026-12-28")
                .put("handled", true)
        )
        assertTrue(BillReminderEngine.dueHits(bills.toString(), LocalDate.of(2026, 12, 28)).isEmpty())
    }
}
