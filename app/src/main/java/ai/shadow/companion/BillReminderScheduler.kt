package ai.shadow.companion

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import kotlin.concurrent.thread

object BillReminderScheduler {
    const val ACTION_CHECK = "ai.shadow.companion.BILL_REMINDER_CHECK"
    private const val REQ = 7501

    fun schedule(context: Context) {
        val app = context.applicationContext
        val alarm = app.getSystemService(AlarmManager::class.java) ?: return
        val delay = IstCalendar.millisUntilHourIst(8).coerceAtLeast(20_000L)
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

    fun checkNow(context: Context): Int {
        val app = context.applicationContext
        val hits = BillReminderEngine.dueHits(SmartAlertStore.dumpBills(app))
        var fired = 0
        for (hit in hits) {
            val key = BillReminderEngine.reminderKey(hit)
            if (SmartAlertStore.reminderSeen(app, key)) continue
            val row = BillReminderEngine.toAlertRow(hit)
            if (!SmartAlertStore.storeReminder(app, row)) {
                SmartAlertStore.markReminderSeen(app, key)
                continue
            }
            SmartAlertStore.markReminderSeen(app, key)
            NotificationHub.showImportant(
                app,
                row.optString("id"),
                "${hit.service} · Bill reminder",
                row.optString("title")
            )
            if (SmartAlertStore.telegramForwardEnabled(app) && UpiAlertStore.telegramReady(app)) {
                val text = buildString {
                    append("[SHADOW ALERT]\n")
                    append(hit.urgency.uppercase())
                    append(" · Bill due\n")
                    append(hit.service)
                    if (hit.amount.isNotBlank()) append(" · ").append(hit.amount)
                    append('\n')
                    append(row.optString("title"))
                    append("\nDue ")
                    append(hit.dueDate)
                }
                thread(name = "shadow-bill-telegram") {
                    AutoTradeHttp.sendTelegram(
                        UpiAlertStore.telegramToken(app),
                        UpiAlertStore.telegramChatId(app),
                        text
                    )
                }
            }
            fired += 1
        }
        if (fired > 0) MainActivity.notifySmartAlerts()
        schedule(app)
        return fired
    }

    private fun pending(context: Context): PendingIntent {
        val intent = Intent(context, BillReminderReceiver::class.java).apply { action = ACTION_CHECK }
        return PendingIntent.getBroadcast(
            context,
            REQ,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }
}
