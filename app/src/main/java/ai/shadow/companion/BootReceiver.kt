package ai.shadow.companion

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action ?: return
        if (
            action == Intent.ACTION_BOOT_COMPLETED ||
            action == Intent.ACTION_LOCKED_BOOT_COMPLETED ||
            action == Intent.ACTION_MY_PACKAGE_REPLACED
        ) {
            ReminderScheduler.rescheduleAll(context.applicationContext)
            DigestScheduler.schedule(context.applicationContext)
            val app = context.applicationContext
            if (UpiAlertStore.dailySummaryEnabled(app)) {
                UpiSummaryScheduler.schedule(app)
            }
            BillReminderScheduler.schedule(app)
            BillReminderScheduler.checkNow(app)
            if (LocationStore.isEnabled(app) || LifeStore.prefs(app).getBoolean("auto_mode", false)) {
                LocationTimelineService.start(app)
            }
            ShadowWorkScheduler.scheduleAll(app)
            LifeMonitor.start(app)
            SleepSignals.register(app)
            PiDelivery.schedule(app)
            PiTelegram.start(app)
            val snapshot = AutoTradeStore.snapshot(app)
            val auto = snapshot.optBoolean("auto", false)
            val open = snapshot.optJSONArray("positions")?.length() ?: 0
            if (auto || open > 0) {
                AutoTradeController.start(app)
            }
        }
    }
}
