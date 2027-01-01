package ai.shadow.companion

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import java.util.Calendar
import java.util.TimeZone

object DigestScheduler {
    private const val PREFS = "shadow_digest_v83"
    private const val KEY_HOUR = "hour"
    private const val KEY_ON = "enabled"

    fun setSchedule(context: Context, enabled: Boolean, hour: Int) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putBoolean(KEY_ON, enabled)
            .putInt(KEY_HOUR, hour.coerceIn(0, 23))
            .apply()
        if (enabled) schedule(context) else cancel(context)
    }

    fun schedule(context: Context) {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        if (!prefs.getBoolean(KEY_ON, false)) return
        val hour = prefs.getInt(KEY_HOUR, 21)
        val zone = TimeZone.getTimeZone("Asia/Kolkata")
        val next = Calendar.getInstance(zone).apply {
            set(Calendar.HOUR_OF_DAY, hour)
            set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
            if (timeInMillis <= System.currentTimeMillis()) add(Calendar.DAY_OF_YEAR, 1)
        }
        val alarm = context.getSystemService(AlarmManager::class.java)
        alarm.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next.timeInMillis, pending(context))
    }

    fun cancel(context: Context) {
        context.getSystemService(AlarmManager::class.java).cancel(pending(context))
    }

    fun showNow(context: Context) {
        val digest = ImportantInboxStore.digest(context)
        NotificationHub.showAlert(
            context,
            "shadow-digest-${IstCalendar.dayKey()}",
            "SHADOW daily digest",
            digest.optString("summary")
        )
        schedule(context)
    }

    private fun pending(context: Context): PendingIntent {
        val intent = Intent(context, DigestReceiver::class.java).setAction(DigestReceiver.ACTION)
        return PendingIntent.getBroadcast(context, 8301, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }
}

class DigestReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        if (intent?.action == ACTION) DigestScheduler.showNow(context.applicationContext)
    }

    companion object {
        const val ACTION = "ai.shadow.companion.DAILY_DIGEST"
    }
}
