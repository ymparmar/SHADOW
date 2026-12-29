package ai.shadow.companion

import android.app.Notification
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

class AutoTradeService : Service() {
    private val executor = Executors.newSingleThreadScheduledExecutor()
    private var loop: ScheduledFuture<*>? = null
    private var wakeLock: PowerManager.WakeLock? = null
    private val started = AtomicBoolean(false)

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        NotificationHub.ensureChannels(this)
        acquireWakeLock()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == AutoTradeController.ACTION_STOP) {
            AutoTradeController.stop(this, disableAuto = true)
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf()
            return START_NOT_STICKY
        }

        val snapshot = AutoTradeStore.snapshot(this)
        val auto = snapshot.optBoolean("auto", false)
        val open = snapshot.optJSONArray("positions")?.length() ?: 0
        if (!auto && open == 0) {
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf()
            return START_NOT_STICKY
        }

        if (!started.get()) {
            startInForeground(buildNotification(snapshot, lastPrice = 0.0, openPnl = 0.0, note = "Starting background scanner…"))
        }
        AutoTradeStore.setRunning(this, true)
        if (started.compareAndSet(false, true)) {
            loop = executor.scheduleAtFixedRate({
                try {
                    tick()
                } catch (err: Exception) {
                    val snapshotNow = AutoTradeStore.snapshot(this)
                    val message = err.message ?: "Price fetch failed"
                    startInForeground(buildNotification(snapshotNow, 0.0, 0.0, message))
                }
            }, 0, SCAN_MS, TimeUnit.MILLISECONDS)
        }
        AutoTradeController.scheduleBackup(this)
        return START_STICKY
    }

    override fun onTimeout(startId: Int, fgsType: Int) {
        handleTimeout()
    }

    override fun onTimeout(startId: Int) {
        handleTimeout()
    }

    override fun onDestroy() {
        loop?.cancel(true)
        loop = null
        started.set(false)
        AutoTradeStore.setRunning(this, false)
        releaseWakeLock()
        executor.shutdownNow()
        if (AutoTradeStore.isAutoEnabled(this) || (AutoTradeStore.snapshot(this).optJSONArray("positions")?.length() ?: 0) > 0) {
            AutoTradeController.scheduleBackup(this)
        }
        super.onDestroy()
    }

    private fun handleTimeout() {
        AutoTradeStore.setRunning(this, false)
        AutoTradeController.scheduleBackup(this)
        try {
            stopForeground(STOP_FOREGROUND_REMOVE)
        } catch (_: Exception) {
        }
        stopSelf()
    }

    private fun tick() {
        acquireWakeLock()
        val result = AutoTradeEngine.runCycle(this)
        val snapshot = AutoTradeStore.snapshot(this)
        val auto = snapshot.optBoolean("auto", false)
        val open = snapshot.optJSONArray("positions")?.length() ?: 0
        if (!auto && open == 0) {
            AutoTradeController.stop(this, disableAuto = false)
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf()
            return
        }
        val notification = buildNotification(snapshot, result.price, result.openPnl, result.botNote)
        startInForeground(notification)
        AutoTradeController.scheduleBackup(this)
        MainActivity.notifyAutoTradeState()
    }

    private fun startInForeground(notification: Notification) {
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(
                NotificationHub.AUTOTRADE_FG_ID,
                notification,
                foregroundTypes()
            )
        } else {
            startForeground(NotificationHub.AUTOTRADE_FG_ID, notification)
        }
    }

    private fun foregroundTypes(): Int {
        var types = ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
        if (Build.VERSION.SDK_INT >= 34) {
            types = types or ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
        }
        return types
    }

    private fun buildNotification(
        snapshot: org.json.JSONObject,
        lastPrice: Double,
        openPnl: Double,
        note: String
    ): Notification {
        val pair = snapshot.optString("pair", "BTCUSDT")
        val live = snapshot.optBoolean("liveMode", false)
        val mode = if (live) "LIVE" else "PAPER"
        val title = "SHADOW Auto-Trade · Watching $pair · $mode"
        val priceText = if (lastPrice > 0.0) "Px ${"%.2f".format(lastPrice)}" else "Px —"
        val pnlText = "Open PnL ${"%.2f".format(openPnl)}"
        val body = "$priceText · $pnlText · ${note.take(80)}"

        val stopIntent = Intent(this, AutoTradeService::class.java).setAction(AutoTradeController.ACTION_STOP)
        val stopPending = PendingIntent.getService(
            this,
            7102,
            stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        return NotificationCompat.Builder(this, NotificationHub.CHANNEL_AUTOTRADE)
            .setSmallIcon(R.drawable.ic_stat_shadow)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText("$body\nBackground Auto-Trade stays on if you leave the app or lock the screen."))
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setShowWhen(true)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setContentIntent(NotificationHub.launchIntent(this, NotificationHub.AUTOTRADE_FG_ID))
            .addAction(0, "Stop", stopPending)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .build()
    }

    private fun acquireWakeLock() {
        try {
            val pm = getSystemService(PowerManager::class.java)
            val lock = wakeLock ?: pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "shadow:autotrade").also {
                it.setReferenceCounted(false)
                wakeLock = it
            }
            if (!lock.isHeld) lock.acquire(10 * 60 * 1000L)
        } catch (_: Exception) {
        }
    }

    private fun releaseWakeLock() {
        try {
            if (wakeLock?.isHeld == true) wakeLock?.release()
        } catch (_: Exception) {
        }
        wakeLock = null
    }

    companion object {
        const val SCAN_MS = 30_000L
    }
}
