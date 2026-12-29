package ai.shadow.companion

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class BillReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val pending = goAsync()
        try {
            BillReminderScheduler.checkNow(context.applicationContext)
        } finally {
            pending.finish()
        }
    }
}
