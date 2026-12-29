package ai.shadow.companion

import android.content.Context
import kotlin.concurrent.thread

object SmartAlertCapture {
    fun handle(
        context: Context,
        packageName: String,
        title: String,
        body: String,
        timestamp: Long
    ) {
        if (packageName == context.packageName) return
        val parsed = SmartAlertParser.parse(title, body, packageName, timestamp) ?: return
        if (!SmartAlertParser.watchedPackage(packageName) && parsed.urgency != "critical") {
            // Unknown apps still capture critical payment failures and overdue bills.
            if (parsed.category != "payment_failed" && parsed.urgency != "critical") return
        }
        val stored = SmartAlertStore.storeParsed(context, parsed) ?: return
        val notifyTitle = "${parsed.service} · ${label(parsed.category)}"
        val notifyBody = buildString {
            append(parsed.title)
            if (!parsed.amount.isNullOrBlank()) append(" · ").append(parsed.amount)
            if (!parsed.dueDate.isNullOrBlank()) append(" · due ").append(parsed.dueDate)
        }
        NotificationHub.showImportant(context, stored.optString("id"), notifyTitle, notifyBody)
        maybeTelegram(context, parsed)
        MainActivity.notifySmartAlerts()
    }

    fun maybeTelegram(context: Context, parsed: SmartAlertParser.Parsed) {
        if (!SmartAlertStore.telegramForwardEnabled(context) || !UpiAlertStore.telegramReady(context)) return
        val text = formatTelegram(parsed)
        thread(name = "shadow-smart-telegram") {
            AutoTradeHttp.sendTelegram(
                UpiAlertStore.telegramToken(context),
                UpiAlertStore.telegramChatId(context),
                text
            )
        }
    }

    fun formatTelegram(parsed: SmartAlertParser.Parsed): String = buildString {
        append("[SHADOW ALERT]\n")
        append(parsed.urgency.uppercase())
        append(" · ")
        append(label(parsed.category))
        append('\n')
        append(parsed.service)
        if (!parsed.amount.isNullOrBlank()) append(" · ").append(parsed.amount)
        append('\n')
        append(parsed.title)
        if (parsed.body.isNotBlank() && parsed.body != parsed.title) {
            append('\n')
            append(parsed.body.take(220))
        }
        if (!parsed.dueDate.isNullOrBlank()) {
            append("\nDue ")
            append(parsed.dueDate)
        }
    }

    fun label(category: String): String = when (category) {
        "payment_failed" -> "Payment failed"
        "subscription_renewal" -> "Subscription renewal"
        "bill_due" -> "Bill due"
        "telecom_usage" -> "Telecom usage"
        "email_alert" -> "Email"
        "social_alert" -> "X"
        else -> "Important alert"
    }
}
