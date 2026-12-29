package ai.shadow.companion

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat

object NotificationHub {
    const val CHANNEL_FREEZE = "shadow_freeze_sticky_v7"
    const val CHANNEL_ALERTS = "shadow_alerts_high_v7"
    const val CHANNEL_IMPORTANT = "shadow_important_alerts_v75"
    const val CHANNEL_AUTOTRADE = "shadow_autotrade_fg_v1"
    const val AUTOTRADE_FG_ID = 7100

    fun ensureChannels(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = context.getSystemService(NotificationManager::class.java)
        val sound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
        val audio = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build()

        val freeze = NotificationChannel(
            CHANNEL_FREEZE,
            "SHADOW Freeze Reminders",
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "Pinned reminders that stay locked until you mark them done."
            enableVibration(true)
            vibrationPattern = longArrayOf(0, 220, 90, 220)
            enableLights(true)
            setSound(sound, audio)
            setShowBadge(true)
            lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
        }

        val alerts = NotificationChannel(
            CHANNEL_ALERTS,
            "SHADOW Alerts",
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "Heads-up alerts, trade notices, and test notifications."
            enableVibration(true)
            vibrationPattern = longArrayOf(0, 180, 80, 180, 80, 240)
            enableLights(true)
            setSound(sound, audio)
            setShowBadge(true)
            lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
        }

        val important = NotificationChannel(
            CHANNEL_IMPORTANT,
            "SHADOW Important Alerts",
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "Payment failures, bill due dates, and subscription renewals captured from this phone."
            enableVibration(true)
            vibrationPattern = longArrayOf(0, 240, 80, 240, 80, 320)
            enableLights(true)
            setSound(sound, audio)
            setShowBadge(true)
            lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
        }

        val autoTrade = NotificationChannel(
            CHANNEL_AUTOTRADE,
            "SHADOW Auto-Trade",
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            description = "Persistent background Auto-Trade status while SHADOW watches the market."
            enableVibration(false)
            setSound(null, null)
            setShowBadge(false)
            lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
        }

        manager.createNotificationChannel(freeze)
        manager.createNotificationChannel(alerts)
        manager.createNotificationChannel(important)
        manager.createNotificationChannel(autoTrade)
    }

    fun notificationId(id: String, sticky: Boolean = false): Int {
        val base = (id.hashCode() and 0x7fffffff) % 100000
        return if (sticky) base + 200000 else base + 1000
    }

    fun launchIntent(context: Context, requestCode: Int): PendingIntent {
        val launch = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        return PendingIntent.getActivity(
            context,
            requestCode,
            launch,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    fun showSticky(context: Context, id: String, title: String, body: String) {
        ensureChannels(context)
        val notifyId = notificationId(id, sticky = true)
        val notification = NotificationCompat.Builder(context, CHANNEL_FREEZE)
            .setSmallIcon(R.drawable.ic_stat_shadow)
            .setContentTitle(title.take(80).ifBlank { "SHADOW Freeze" })
            .setContentText(body.take(180).ifBlank { "Sticky reminder is locked on." })
            .setStyle(NotificationCompat.BigTextStyle().bigText(body.take(500)))
            .setOngoing(true)
            .setAutoCancel(false)
            .setOnlyAlertOnce(false)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setContentIntent(launchIntent(context, notifyId))
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .setVibrate(longArrayOf(0, 220, 90, 220))
            .setTicker(title.take(80))
            .build()
        notify(context, notifyId, notification)
    }

    fun showAlert(context: Context, id: String, title: String, body: String) {
        ensureChannels(context)
        val notifyId = notificationId(id, sticky = false)
        val notification = NotificationCompat.Builder(context, CHANNEL_ALERTS)
            .setSmallIcon(R.drawable.ic_stat_shadow)
            .setContentTitle(title.take(80).ifBlank { "SHADOW Alert" })
            .setContentText(body.take(180).ifBlank { "SHADOW needs your attention." })
            .setStyle(NotificationCompat.BigTextStyle().bigText(body.take(500)))
            .setOngoing(false)
            .setAutoCancel(true)
            .setOnlyAlertOnce(false)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setContentIntent(launchIntent(context, notifyId))
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .setVibrate(longArrayOf(0, 180, 80, 180, 80, 240))
            .setTicker(title.take(80))
            .setWhen(System.currentTimeMillis())
            .setShowWhen(true)
            .build()
        notify(context, notifyId, notification)
    }

    fun showImportant(context: Context, id: String, title: String, body: String) {
        ensureChannels(context)
        val notifyId = notificationId("important-$id", sticky = false)
        val notification = NotificationCompat.Builder(context, CHANNEL_IMPORTANT)
            .setSmallIcon(R.drawable.ic_stat_shadow)
            .setContentTitle(title.take(80).ifBlank { "SHADOW Important Alert" })
            .setContentText(body.take(180).ifBlank { "SHADOW captured an important payment or bill alert." })
            .setStyle(NotificationCompat.BigTextStyle().bigText(body.take(500)))
            .setOngoing(false)
            .setAutoCancel(true)
            .setOnlyAlertOnce(true)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setContentIntent(launchIntent(context, notifyId))
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .setVibrate(longArrayOf(0, 240, 80, 240, 80, 320))
            .setTicker(title.take(80))
            .setWhen(System.currentTimeMillis())
            .setShowWhen(true)
            .build()
        notify(context, notifyId, notification)
    }

    fun cancel(context: Context, id: String) {
        val manager = NotificationManagerCompat.from(context)
        manager.cancel(notificationId(id, sticky = false))
        manager.cancel(notificationId(id, sticky = true))
    }

    fun cancelAutoTradeForeground(context: Context) {
        try {
            NotificationManagerCompat.from(context).cancel(AUTOTRADE_FG_ID)
        } catch (_: Exception) {
        }
    }

    private fun notify(context: Context, id: Int, notification: android.app.Notification) {
        try {
            NotificationManagerCompat.from(context).notify(id, notification)
        } catch (_: SecurityException) {
            // POST_NOTIFICATIONS not granted yet.
        }
    }
}
