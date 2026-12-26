package ai.shadow.companion

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.PowerManager

class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val id = intent?.getStringExtra(EXTRA_ID) ?: return
        val pending = goAsync()
        val wakeLock = try {
            val pm = context.getSystemService(PowerManager::class.java)
            pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "shadow:reminder").apply {
                setReferenceCounted(false)
                acquire(15_000L)
            }
        } catch (_: Exception) {
            null
        }
        try {
            ReminderScheduler.onAlarm(context.applicationContext, id)
        } finally {
            try {
                if (wakeLock?.isHeld == true) wakeLock.release()
            } catch (_: Exception) {
            }
            pending.finish()
        }
    }

    companion object {
        const val ACTION_FIRE = "ai.shadow.companion.REMINDER_FIRE"
        const val EXTRA_ID = "reminder_id"
    }
}
