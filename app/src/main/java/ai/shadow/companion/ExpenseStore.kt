package ai.shadow.companion

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

object ExpenseStore {
    private const val PREFS = "shadow_expense_v79"
    private const val KEY_LEDGER = "ledger"
    private const val KEY_AUTO = "auto_reports"
    private const val KEY_LAST_DAILY = "last_daily"
    private const val KEY_LAST_MONTHLY = "last_monthly"

    fun prefs(context: Context) =
        context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun applyWebConfig(context: Context, raw: String) {
        val json = try {
            JSONObject(raw)
        } catch (_: Exception) {
            return
        }
        val editor = prefs(context).edit()
        if (json.has("entries")) editor.putString(KEY_LEDGER, json.optJSONArray("entries")?.toString() ?: "[]")
        if (json.has("autoReports")) editor.putBoolean(KEY_AUTO, json.optBoolean("autoReports", false))
        editor.apply()
        ShadowWorkScheduler.scheduleReports(context)
    }

    fun autoReports(context: Context) = prefs(context).getBoolean(KEY_AUTO, false)

    fun entries(context: Context): JSONArray = try {
        JSONArray(prefs(context).getString(KEY_LEDGER, "[]"))
    } catch (_: Exception) {
        JSONArray()
    }

    fun lastDaily(context: Context) = prefs(context).getString(KEY_LAST_DAILY, "") ?: ""
    fun lastMonthly(context: Context) = prefs(context).getString(KEY_LAST_MONTHLY, "") ?: ""
    fun markDaily(context: Context, day: String) = prefs(context).edit().putString(KEY_LAST_DAILY, day).apply()
    fun markMonthly(context: Context, month: String) = prefs(context).edit().putString(KEY_LAST_MONTHLY, month).apply()

    fun formatReport(context: Context, kind: String, key: String): String {
        val rows = entries(context)
        var spent = 0.0
        var income = 0.0
        var count = 0
        val cats = linkedMapOf<String, Double>()
        for (i in 0 until rows.length()) {
            val row = rows.optJSONObject(i) ?: continue
            val day = row.optString("day")
            val match = if (kind == "day") day == key else day.startsWith(key)
            if (!match) continue
            val amount = row.optDouble("amount", 0.0)
            count += 1
            if (row.optString("type") == "income") income += amount
            else {
                spent += amount
                val cat = row.optString("category", "Expense")
                cats[cat] = (cats[cat] ?: 0.0) + amount
            }
        }
        val title = if (kind == "day") "SHADOW daily expense report · $key" else "SHADOW monthly expense report · $key"
        val breakdown = cats.entries.sortedByDescending { it.value }.take(8)
            .joinToString("\n") { "• ${it.key}: ₹${"%.0f".format(it.value)}" }
            .ifBlank { "Breakdown: no expenses logged yet." }
        return listOf(
            title,
            "Total Spent: ₹${"%.0f".format(spent)}",
            "Total Income: ₹${"%.0f".format(income)}",
            "Net Balance: ₹${"%.0f".format(income - spent)}",
            "Transactions: $count",
            breakdown
        ).joinToString("\n")
    }
}
