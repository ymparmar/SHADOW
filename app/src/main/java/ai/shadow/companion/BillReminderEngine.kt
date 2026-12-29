package ai.shadow.companion

import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate
import java.time.temporal.ChronoUnit

object BillReminderEngine {
    data class DueHit(
        val billId: String,
        val service: String,
        val amount: String,
        val dueDate: String,
        val category: String,
        val milestone: String,
        val daysUntil: Long,
        val urgency: String
    )

    fun dueHits(billsJson: String, today: LocalDate = LocalDate.now(IstCalendar.ZONE)): List<DueHit> {
        val bills = try {
            JSONArray(billsJson)
        } catch (_: Exception) {
            JSONArray()
        }
        val hits = mutableListOf<DueHit>()
        for (i in 0 until bills.length()) {
            val bill = bills.optJSONObject(i) ?: continue
            if (bill.optBoolean("handled", false) || bill.optString("status") == "handled") continue
            val due = bill.optString("dueDate")
            val dueDate = runCatching { LocalDate.parse(due) }.getOrNull() ?: continue
            val days = ChronoUnit.DAYS.between(today, dueDate)
            val milestone = when (days) {
                3L -> "3d"
                1L -> "1d"
                0L -> "due"
                else -> if (days < 0) "overdue" else null
            } ?: continue
            hits.add(
                DueHit(
                    billId = bill.optString("id"),
                    service = bill.optString("service").ifBlank { "Bill" },
                    amount = bill.optString("amount"),
                    dueDate = due,
                    category = bill.optString("category").ifBlank { "bill" },
                    milestone = milestone,
                    daysUntil = days,
                    urgency = if (days <= 1) "critical" else "upcoming"
                )
            )
        }
        return hits
    }

    fun reminderKey(hit: DueHit): String = "bill|${hit.billId}|${hit.dueDate}|${hit.milestone}"

    fun toAlertRow(hit: DueHit, now: Long = System.currentTimeMillis()): JSONObject {
        val title = when (hit.milestone) {
            "3d" -> "${hit.service} is due in 3 days"
            "1d" -> "${hit.service} is due tomorrow"
            "due" -> "${hit.service} is due today"
            else -> "${hit.service} is overdue"
        }
        return JSONObject()
            .put("id", "bill_${hit.billId}_${hit.dueDate}_${hit.milestone}")
            .put("service", hit.service)
            .put("category", if (hit.category == "subscription") "subscription_renewal" else "bill_due")
            .put("urgency", hit.urgency)
            .put("amount", hit.amount)
            .put("dueDate", hit.dueDate)
            .put("title", title)
            .put("body", listOf(hit.amount, "Due ${hit.dueDate}").filter { it.isNotBlank() }.joinToString(" · "))
            .put("sourcePackage", "shadow.bills")
            .put("timestamp", now)
            .put("dedupeKey", reminderKey(hit))
            .put("status", "open")
            .put("origin", "bill")
    }
}
