package ai.shadow.companion

import android.content.Context
import java.time.ZonedDateTime

object PiAlerts {
    fun onImportant(context: Context, kind: String, title: String, body: String) {
        val prefs = LifeStore.prefs(context)
        if (!prefs.getBoolean("pi_alerts", true)) return
        val enabled = prefs.getBoolean("pi_cat_$kind", true)
        val hour = ZonedDateTime.now(IstCalendar.ZONE).hour
        val quietStart = prefs.getInt("pi_quiet_start", 23)
        val quietEnd = prefs.getInt("pi_quiet_end", 7)
        val quiet = WhatsAppReplyEngine.inQuietHours(System.currentTimeMillis(), quietStart, quietEnd) || hour < 0
        val action = AlertPriority.decide(kind, "$title $body", quiet, enabled)
        if (action == "skip") return
        val safeTitle = NoticeClassifier.redact(title).ifBlank { "SHADOW P.I." }
        val safeBody = NoticeClassifier.redact(body)
        if (action == "heads-up") {
            NotificationHub.showImportant(context, "pi-$kind-${System.currentTimeMillis()}", safeTitle, safeBody)
        } else {
            NotificationHub.showAlert(context, "pi-digest-$kind", "P.I. digest", "$safeTitle · $safeBody")
        }
    }
}
