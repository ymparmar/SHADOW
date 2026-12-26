package ai.shadow.companion

import android.app.Notification
import android.content.Context
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale
import java.util.regex.Pattern

class UpiNotificationListener : NotificationListenerService() {
    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        if (sbn == null) return
        val pkg = sbn.packageName ?: return
        val source = SOURCE_BY_PACKAGE[pkg] ?: return
        val extras = sbn.notification?.extras ?: return
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()
        val text = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString().orEmpty()
        val big = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString().orEmpty()
        val combined = listOf(title, text, big).filter { it.isNotBlank() }.joinToString(" · ")
        if (combined.isBlank()) return
        val parsed = parsePayment(combined) ?: return
        store(
            applicationContext,
            JSONObject()
                .put("id", "${pkg}_${sbn.postTime}_${parsed.amount}_${parsed.type}")
                .put("amount", parsed.amount)
                .put("type", parsed.type)
                .put("merchant", parsed.merchant)
                .put("source", source)
                .put("raw", combined.take(280))
                .put("at", sbn.postTime)
        )
        MainActivity.notifyAutoTransactions()
    }

    companion object {
        private const val PREFS = "shadow_upi_auto_v7"
        private const val KEY = "transactions"

        private val SOURCE_BY_PACKAGE = mapOf(
            "com.google.android.apps.nbu.paisa.user" to "GPay",
            "com.phonepe.app" to "PhonePe",
            "net.one97.paytm" to "Paytm",
            "in.org.npci.upiapp" to "BHIM",
            "in.amazon.mShop.android.shopping" to "Amazon Pay",
            "com.amazon.mShop.android.shopping" to "Amazon Pay",
            "com.snapwork.hdfc" to "HDFC",
            "com.hdfcbank.payzapp" to "HDFC",
            "com.hdfc.bank" to "HDFC",
            "com.sbi.lotusintouch" to "SBI",
            "com.sbi.SBIFreedomPlus" to "SBI",
            "com.csam.icici.bank.imobile" to "ICICI",
            "com.axis.mobile" to "Axis",
            "com.msf.kbank.mobile" to "Kotak",
            "com.kotak.bank.mobile" to "Kotak"
        )

        private val AMOUNT = Pattern.compile(
            "(?:(?:rs\\.?|inr|₹)\\s*([0-9]+(?:,[0-9]{2,3})*(?:\\.[0-9]{1,2})?))|(?:([0-9]+(?:,[0-9]{2,3})*(?:\\.[0-9]{1,2})?)\\s*(?:rs\\.?|inr|₹))",
            Pattern.CASE_INSENSITIVE
        )
        private val CREDIT = Pattern.compile(
            "\\b(credited|received|received from|deposited|refund(?:ed)?|cashback)\\b",
            Pattern.CASE_INSENSITIVE
        )
        private val DEBIT = Pattern.compile(
            "\\b(debited|paid|sent|spent|withdrawn|purchase|paid to|sent to)\\b",
            Pattern.CASE_INSENSITIVE
        )
        private val MERCHANT = Pattern.compile(
            "(?:to|from|at|towards)\\s+([A-Za-z0-9 .&'_-]{2,48}|[A-Za-z0-9._-]{2,64}@[A-Za-z]{2,})",
            Pattern.CASE_INSENSITIVE
        )
        private val VPA = Pattern.compile("[A-Za-z0-9._-]{2,64}@[A-Za-z]{2,}")

        data class Parsed(val amount: Double, val type: String, val merchant: String)

        fun parsePayment(raw: String): Parsed? {
            val text = raw.replace('\u00a0', ' ')
            val amountMatch = AMOUNT.matcher(text)
            if (!amountMatch.find()) return null
            val amountRaw = (amountMatch.group(1) ?: amountMatch.group(2) ?: return null).replace(",", "")
            val amount = amountRaw.toDoubleOrNull() ?: return null
            if (amount <= 0.0 || amount > 1_000_000.0) return null
            val type = when {
                CREDIT.matcher(text).find() && !DEBIT.matcher(text).find() -> "credit"
                DEBIT.matcher(text).find() -> "debit"
                CREDIT.matcher(text).find() -> "credit"
                else -> "debit"
            }
            val vpa = VPA.matcher(text).let { if (it.find()) it.group() else "" }
            val merchantMatch = MERCHANT.matcher(text)
            val merchant = when {
                vpa.isNotBlank() -> vpa
                merchantMatch.find() -> merchantMatch.group(1)?.trim().orEmpty()
                else -> "UPI"
            }.ifBlank { "UPI" }
            return Parsed(amount, type, merchant.take(48))
        }

        fun store(context: Context, row: JSONObject) {
            val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            val existing = try {
                JSONArray(prefs.getString(KEY, "[]"))
            } catch (_: Exception) {
                JSONArray()
            }
            val id = row.optString("id")
            for (i in 0 until existing.length()) {
                if (existing.optJSONObject(i)?.optString("id") == id) return
            }
            val next = JSONArray()
            next.put(row)
            val keep = minOf(existing.length(), 199)
            for (i in 0 until keep) next.put(existing.get(i))
            prefs.edit().putString(KEY, next.toString()).apply()
        }

        fun dump(context: Context): String {
            return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, "[]") ?: "[]"
        }

        fun listenerEnabled(context: Context): Boolean {
            val enabled = android.provider.Settings.Secure.getString(
                context.contentResolver,
                "enabled_notification_listeners"
            ) ?: return false
            val pkg = context.packageName.lowercase(Locale.US)
            return enabled.lowercase(Locale.US).contains(pkg)
        }
    }
}
