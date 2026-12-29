package ai.shadow.companion

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.SystemClock
import androidx.core.content.ContextCompat

object AutoTradeController {
    const val ACTION_STOP = "ai.shadow.companion.AUTOTRADE_STOP"
    const val ACTION_BACKUP_SCAN = "ai.shadow.companion.AUTOTRADE_BACKUP_SCAN"
    private const val BACKUP_REQ = 7101
    private const val BACKUP_DELAY_MS = 60_000L

    fun start(context: Context): Boolean {
        val app = context.applicationContext
        if (!AutoTradeStore.isAutoEnabled(app) && AutoTradeStore.snapshot(app).optJSONArray("positions")?.length() == 0) {
            return false
        }
        return try {
            if (!AutoTradeStore.isRunning(app)) {
                val intent = Intent(app, AutoTradeService::class.java)
                ContextCompat.startForegroundService(app, intent)
            }
            scheduleBackup(app)
            true
        } catch (_: Exception) {
            scheduleBackup(app)
            false
        }
    }

    fun stop(context: Context, disableAuto: Boolean) {
        val app = context.applicationContext
        if (disableAuto) AutoTradeStore.setAuto(app, false)
        AutoTradeStore.setRunning(app, false)
        cancelBackup(app)
        try {
            app.stopService(Intent(app, AutoTradeService::class.java))
        } catch (_: Exception) {
        }
        NotificationHub.cancelAutoTradeForeground(app)
    }

    fun syncFromWeb(context: Context, jsonConfig: String): String {
        return try {
            val incoming = org.json.JSONObject(jsonConfig)
            val force = incoming.optBoolean("forcePositions", false)
            val next = AutoTradeStore.applyWebConfig(context, jsonConfig, force)
            val auto = next.optBoolean("auto", false)
            val open = next.optJSONArray("positions")?.length() ?: 0
            if (auto || open > 0) {
                start(context)
            } else {
                stop(context, disableAuto = false)
            }
            AutoTradeStore.publicState(context).toString()
        } catch (err: Exception) {
            org.json.JSONObject()
                .put("ok", false)
                .put("error", err.message ?: "sync failed")
                .toString()
        }
    }

    fun scheduleBackup(context: Context) {
        val app = context.applicationContext
        val alarm = app.getSystemService(AlarmManager::class.java) ?: return
        val triggerAt = SystemClock.elapsedRealtime() + BACKUP_DELAY_MS
        val pending = backupIntent(app)
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                alarm.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, triggerAt, pending)
            } else {
                alarm.set(AlarmManager.ELAPSED_REALTIME_WAKEUP, triggerAt, pending)
            }
        } catch (_: Exception) {
        }
    }

    fun cancelBackup(context: Context) {
        val alarm = context.applicationContext.getSystemService(AlarmManager::class.java) ?: return
        try {
            alarm.cancel(backupIntent(context.applicationContext))
        } catch (_: Exception) {
        }
    }

    private fun backupIntent(context: Context): PendingIntent {
        val intent = Intent(context, AutoTradeReceiver::class.java).setAction(ACTION_BACKUP_SCAN)
        return PendingIntent.getBroadcast(
            context,
            BACKUP_REQ,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }
}
