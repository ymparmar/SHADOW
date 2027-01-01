package ai.shadow.companion

import android.app.Notification
import android.content.Context
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale
import kotlin.concurrent.thread

class UpiNotificationListener : NotificationListenerService() {
    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        if (sbn == null) return
        val pkg = sbn.packageName ?: return
        val extras = sbn.notification?.extras ?: return
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()
        val text = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString().orEmpty()
        val big = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString().orEmpty()
        val sub = extras.getCharSequence(Notification.EXTRA_SUB_TEXT)?.toString().orEmpty()
        val summary = extras.getCharSequence(Notification.EXTRA_SUMMARY_TEXT)?.toString().orEmpty()
        val info = extras.getCharSequence(Notification.EXTRA_INFO_TEXT)?.toString().orEmpty()
        val lines = extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES)
        val combined = UpiPaymentParser.combineNotificationText(title, text, big, lines, sub, summary, info)
        if (combined.isBlank()) return
        PassiveCollector.noteNotification(applicationContext, pkg)
        SmartAlertCapture.handle(applicationContext, pkg, title, combined, sbn.postTime)
        val important = ImportantInboxStore.capture(applicationContext, pkg, title, combined, sbn.postTime)
        if (important != null) {
            PiAlerts.onImportant(applicationContext, important.optString("kind"), important.optString("title"), important.optString("body"))
        }
        WhatsAppReplyHandler.handle(applicationContext, sbn)
        val source = UpiPaymentParser.sourceFor(pkg) ?: return
        val parsed = UpiPaymentParser.parsePayment(combined) ?: return
        val row = JSONObject()
            .put("id", "${pkg}_${sbn.postTime}_${parsed.amount}_${parsed.type}")
            .put("amount", parsed.amount)
            .put("type", parsed.type)
            .put("merchant", parsed.merchant)
            .put("source", source)
            .put("raw", combined.take(280))
            .put("at", sbn.postTime)
            .put("day", IstCalendar.dayKey(sbn.postTime))
        val stored = store(applicationContext, row)
        if (!stored) return
        MainActivity.notifyAutoTransactions()
        maybeSendInstantAlert(applicationContext, parsed, source, sbn.postTime)
    }

    companion object {
        private const val PREFS = "shadow_upi_auto_v7"
        private const val KEY = "transactions"
        private const val DEDUPE_MS = 120_000L

        fun parsePayment(raw: String): UpiPaymentParser.Parsed? = UpiPaymentParser.parsePayment(raw)

        fun store(context: Context, row: JSONObject): Boolean {
            val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            val existing = try {
                JSONArray(prefs.getString(KEY, "[]"))
            } catch (_: Exception) {
                JSONArray()
            }
            val id = row.optString("id")
            val amount = row.optDouble("amount", 0.0)
            val type = row.optString("type")
            val at = row.optLong("at", 0L)
            for (i in 0 until existing.length()) {
                val prev = existing.optJSONObject(i) ?: continue
                if (prev.optString("id") == id) return false
                val sameMoney = prev.optString("type") == type &&
                    kotlin.math.abs(prev.optDouble("amount", 0.0) - amount) < 0.009
                val closeInTime = kotlin.math.abs(prev.optLong("at", 0L) - at) <= DEDUPE_MS
                if (sameMoney && closeInTime) return false
            }
            val next = JSONArray()
            next.put(row)
            val keep = minOf(existing.length(), 199)
            for (i in 0 until keep) next.put(existing.get(i))
            prefs.edit().putString(KEY, next.toString()).apply()
            return true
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

        private fun maybeSendInstantAlert(
            context: Context,
            parsed: UpiPaymentParser.Parsed,
            source: String,
            at: Long
        ) {
            if (!UpiAlertStore.instantTelegramEnabled(context) || !UpiAlertStore.telegramReady(context)) return
            val kind = if (parsed.type == "credit") "CREDIT" else "DEBIT"
            val text = buildString {
                append("SHADOW UPI · ")
                append(kind)
                append('\n')
                append("₹")
                append("%.2f".format(parsed.amount))
                append(" · ")
                append(parsed.merchant)
                append('\n')
                append(source)
                append(" · ")
                append(IstCalendar.formatIst(at))
            }
            thread(name = "shadow-upi-telegram") {
                AutoTradeHttp.sendTelegram(
                    UpiAlertStore.telegramToken(context),
                    UpiAlertStore.telegramChatId(context),
                    text
                )
            }
        }
    }
}
