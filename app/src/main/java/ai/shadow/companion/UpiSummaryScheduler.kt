package ai.shadow.companion

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import org.json.JSONArray

object UpiSummaryScheduler {
    const val ACTION_DAILY = "ai.shadow.companion.UPI_DAILY_SUMMARY"
    private const val REQ = 7202
    const val SUMMARY_HOUR_IST = 21

    data class Totals(
        val spent: Double,
        val received: Double,
        val count: Int,
        val dayKey: String
    )

    fun schedule(context: Context) {
        val app = context.applicationContext
        val alarm = app.getSystemService(AlarmManager::class.java) ?: return
        val delay = IstCalendar.millisUntilHourIst(SUMMARY_HOUR_IST).coerceAtLeast(15_000L)
        val triggerAt = System.currentTimeMillis() + delay
        val pending = pending(app)
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !alarm.canScheduleExactAlarms()) {
                alarm.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pending)
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                alarm.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pending)
            } else {
                alarm.setExact(AlarmManager.RTC_WAKEUP, triggerAt, pending)
            }
        } catch (_: SecurityException) {
            alarm.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pending)
        }
    }

    fun cancel(context: Context) {
        val alarm = context.applicationContext.getSystemService(AlarmManager::class.java) ?: return
        try {
            alarm.cancel(pending(context.applicationContext))
        } catch (_: Exception) {
        }
    }

    fun showNow(context: Context, reason: String = "on-demand"): Totals {
        val totals = totalsForToday(context)
        val body = format(totals)
        NotificationHub.showAlert(
            context,
            "shadow-upi-summary-${totals.dayKey}-$reason",
            "SHADOW UPI · ${totals.dayKey}",
            body
        )
        if (UpiAlertStore.telegramReady(context)) {
            AutoTradeHttp.sendTelegram(
                UpiAlertStore.telegramToken(context),
                UpiAlertStore.telegramChatId(context),
                "SHADOW UPI daily summary\n$body"
            )
        }
        return totals
    }

    fun totalsForToday(context: Context, nowMs: Long = System.currentTimeMillis()): Totals {
        val day = IstCalendar.dayKey(nowMs)
        val rows = try {
            JSONArray(UpiNotificationListener.dump(context))
        } catch (_: Exception) {
            JSONArray()
        }
        var spent = 0.0
        var received = 0.0
        var count = 0
        for (i in 0 until rows.length()) {
            val row = rows.optJSONObject(i) ?: continue
            val at = row.optLong("at", 0L)
            if (at <= 0L || IstCalendar.dayKey(at) != day) continue
            val amount = row.optDouble("amount", 0.0)
            if (amount <= 0.0) continue
            count += 1
            if (row.optString("type") == "credit") received += amount else spent += amount
        }
        return Totals(spent, received, count, day)
    }

    fun format(totals: Totals): String {
        return "Spent ₹${"%.2f".format(totals.spent)} · Received ₹${"%.2f".format(totals.received)} · ${totals.count} tx"
    }

    private fun pending(context: Context): PendingIntent {
        val intent = Intent(context, UpiSummaryReceiver::class.java).setAction(ACTION_DAILY)
        return PendingIntent.getBroadcast(
            context,
            REQ,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }
}
