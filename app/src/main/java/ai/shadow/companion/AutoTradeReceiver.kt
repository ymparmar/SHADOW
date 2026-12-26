package ai.shadow.companion

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.PowerManager
import java.util.concurrent.Executors

class AutoTradeReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action ?: return
        val app = context.applicationContext
        when (action) {
            AutoTradeController.ACTION_STOP -> {
                AutoTradeController.stop(app, disableAuto = true)
            }
            AutoTradeController.ACTION_BACKUP_SCAN,
            Intent.ACTION_BOOT_COMPLETED,
            Intent.ACTION_LOCKED_BOOT_COMPLETED,
            Intent.ACTION_MY_PACKAGE_REPLACED -> {
                val pending = goAsync()
                val wakeLock = try {
                    app.getSystemService(PowerManager::class.java)
                        .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "shadow:autotrade-backup")
                        .apply {
                            setReferenceCounted(false)
                            acquire(25_000L)
                        }
                } catch (_: Exception) {
                    null
                }
                executor.execute {
                    try {
                        val snapshot = AutoTradeStore.snapshot(app)
                        val auto = snapshot.optBoolean("auto", false)
                        val open = snapshot.optJSONArray("positions")?.length() ?: 0
                        if (!auto && open == 0) {
                            AutoTradeController.cancelBackup(app)
                            return@execute
                        }
                        if (!AutoTradeStore.isRunning(app)) {
                            AutoTradeEngine.runCycle(app)
                            AutoTradeController.start(app)
                        } else {
                            AutoTradeController.scheduleBackup(app)
                        }
                    } catch (_: Exception) {
                        AutoTradeController.scheduleBackup(app)
                    } finally {
                        try {
                            if (wakeLock?.isHeld == true) wakeLock.release()
                        } catch (_: Exception) {
                        }
                        pending.finish()
                    }
                }
            }
        }
    }

    companion object {
        private val executor = Executors.newSingleThreadExecutor()
    }
}
