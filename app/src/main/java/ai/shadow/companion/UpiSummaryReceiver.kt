package ai.shadow.companion

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.PowerManager

class UpiSummaryReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        if (intent?.action != UpiSummaryScheduler.ACTION_DAILY) return
        val pending = goAsync()
        val app = context.applicationContext
        val wakeLock = try {
            val pm = app.getSystemService(PowerManager::class.java)
            pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "shadow:upi-summary").apply {
                setReferenceCounted(false)
                acquire(20_000L)
            }
        } catch (_: Exception) {
            null
        }
        try {
            if (UpiAlertStore.dailySummaryEnabled(app)) {
                UpiSummaryScheduler.showNow(app, reason = "eod")
            }
        } finally {
            UpiSummaryScheduler.schedule(app)
            try {
                if (wakeLock?.isHeld == true) wakeLock.release()
            } catch (_: Exception) {
            }
            pending.finish()
        }
    }
}
