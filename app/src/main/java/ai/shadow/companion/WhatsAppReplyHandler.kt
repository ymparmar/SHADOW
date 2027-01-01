package ai.shadow.companion

import android.app.Notification
import android.app.PendingIntent
import android.app.RemoteInput
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.service.notification.StatusBarNotification
import androidx.core.app.NotificationCompat
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread

object WhatsAppReplyHandler {
    fun handle(context: Context, sbn: StatusBarNotification) {
        val pkg = sbn.packageName ?: return
        if (pkg != "com.whatsapp" && pkg != "com.whatsapp.w4b") return
        if (!LifeStore.sourceOn(context, "whatsapp")) return
        val extras = sbn.notification?.extras ?: return
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()
        val text = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString().orEmpty()
        if (title.isBlank() || text.isBlank()) return
        if (sbn.notification.flags and Notification.FLAG_GROUP_SUMMARY != 0) return
        val isGroup = extras.getBoolean("android.isGroupConversation") || text.contains(": ")
        val key = "${sbn.key}|${text.take(80)}"
        val config = config(context)
        val message = WhatsAppMessage(key, pkg, title, text, isGroup, sbn.postTime)
        val decision = WhatsAppReplyEngine.decide(message, config, LifeStore.seenKeys(context), LifeStore.sentTimes(context))
        if (decision.action == "skip") return
        if (!LifeStore.rememberMessage(context, key)) return
        thread(name = "shadow-wa-reply") {
            val reply = if (config.mode == "smart" && decision.reason != "reel link") {
                smartReply(context, title, text) ?: config.awayTemplate
            } else decision.reply
            if (decision.action == "suggest") {
                LifeStore.logReply(context, logRow(title, text, reply, "suggest", "suggested"))
                showSuggestion(context, title, reply, sbn)
                return@thread
            }
            val sent = sendRemoteReply(context, sbn, reply)
            LifeStore.logReply(
                context,
                logRow(title, text, reply, config.mode, if (sent) "sent" else "failed")
            )
        }
    }

    fun sendPending(context: Context, sbn: StatusBarNotification, reply: String): Boolean {
        val sent = sendRemoteReply(context, sbn, reply)
        if (sent) {
            LifeStore.logReply(
                context,
                logRow(
                    sbn.notification.extras.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty(),
                    sbn.notification.extras.getCharSequence(Notification.EXTRA_TEXT)?.toString().orEmpty(),
                    reply,
                    "suggest",
                    "sent"
                )
            )
        }
        return sent
    }

    fun config(context: Context): WhatsAppConfig {
        val prefs = LifeStore.prefs(context)
        return WhatsAppConfig(
            enabled = prefs.getBoolean("wa_enabled", false),
            mode = prefs.getString("wa_mode", "suggest") ?: "suggest",
            allowlist = split(prefs.getString("wa_allow", "")),
            blocklist = split(prefs.getString("wa_block", "")),
            groupsEnabled = prefs.getBoolean("wa_groups", false),
            quietStartHour = prefs.getInt("wa_quiet_start", 23),
            quietEndHour = prefs.getInt("wa_quiet_end", 7),
            rateLimitPerHour = prefs.getInt("wa_rate", 6),
            reelReply = prefs.getString("wa_reel", "😂🔥") ?: "😂🔥",
            awayTemplate = prefs.getString("wa_away", "Abhi busy hoon, thodi der mein reply karta/karti hoon.")
                ?: "Abhi busy hoon, thodi der mein reply karta/karti hoon."
        )
    }

    fun saveConfig(context: Context, json: JSONObject) {
        LifeStore.prefs(context).edit()
            .putBoolean("wa_enabled", json.optBoolean("enabled", false))
            .putString("wa_mode", json.optString("mode", "suggest"))
            .putString("wa_allow", json.optString("allowlist"))
            .putString("wa_block", json.optString("blocklist"))
            .putBoolean("wa_groups", json.optBoolean("groupsEnabled", false))
            .putInt("wa_quiet_start", json.optInt("quietStartHour", 23))
            .putInt("wa_quiet_end", json.optInt("quietEndHour", 7))
            .putInt("wa_rate", json.optInt("rateLimitPerHour", 6))
            .putString("wa_reel", json.optString("reelReply", "😂🔥"))
            .putString("wa_away", json.optString("awayTemplate", "Abhi busy hoon, thodi der mein reply karta/karti hoon."))
            .putBoolean("wa_warned", json.optBoolean("warned", prefsWarned(context)))
            .apply()
        LifeStore.setSource(context, "whatsapp", json.optBoolean("enabled", false))
    }

    fun configJson(context: Context): JSONObject {
        val cfg = config(context)
        return JSONObject()
            .put("enabled", cfg.enabled)
            .put("mode", cfg.mode)
            .put("allowlist", cfg.allowlist.joinToString(", "))
            .put("blocklist", cfg.blocklist.joinToString(", "))
            .put("groupsEnabled", cfg.groupsEnabled)
            .put("quietStartHour", cfg.quietStartHour)
            .put("quietEndHour", cfg.quietEndHour)
            .put("rateLimitPerHour", cfg.rateLimitPerHour)
            .put("reelReply", cfg.reelReply)
            .put("awayTemplate", cfg.awayTemplate)
            .put("warned", prefsWarned(context))
    }

    private fun prefsWarned(context: Context) = LifeStore.prefs(context).getBoolean("wa_warned", false)

    private fun split(raw: String?): List<String> =
        raw.orEmpty().split(",").map { it.trim() }.filter { it.isNotEmpty() }

    private fun logRow(contact: String, incoming: String, reply: String, mode: String, status: String) =
        JSONObject()
            .put("id", "wa_${System.currentTimeMillis()}")
            .put("contact", contact)
            .put("incoming", incoming)
            .put("reply", reply)
            .put("mode", mode)
            .put("at", System.currentTimeMillis())
            .put("status", status)

    private fun sendRemoteReply(context: Context, sbn: StatusBarNotification, reply: String): Boolean {
        val actions = sbn.notification.actions ?: return false
        for (action in actions) {
            val inputs = action.remoteInputs ?: continue
            if (inputs.isEmpty()) continue
            return try {
                val intent = Intent()
                val bundle = Bundle()
                for (input in inputs) bundle.putCharSequence(input.resultKey, reply)
                RemoteInput.addResultsToIntent(inputs, intent, bundle)
                action.actionIntent.send(context, 0, intent)
                true
            } catch (_: Exception) {
                false
            }
        }
        return false
    }

    private fun showSuggestion(context: Context, title: String, reply: String, sbn: StatusBarNotification) {
        NotificationHub.ensureChannels(context)
        val send = Intent(context, WhatsAppSuggestReceiver::class.java).apply {
            action = WhatsAppSuggestReceiver.ACTION_SEND
            putExtra("key", sbn.key)
            putExtra("reply", reply)
        }
        val pending = PendingIntent.getBroadcast(
            context,
            sbn.key.hashCode(),
            send,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE
        )
        val notification = NotificationCompat.Builder(context, NotificationHub.CHANNEL_ALERTS)
            .setSmallIcon(R.drawable.ic_stat_shadow)
            .setContentTitle("Suggested reply · $title")
            .setContentText(reply)
            .setStyle(NotificationCompat.BigTextStyle().bigText("$reply\n\nWhatsApp cannot take an emoji reaction from a notification, so this sends a text reply."))
            .addAction(0, "Send", pending)
            .setAutoCancel(true)
            .setContentIntent(NotificationHub.launchIntent(context, 8401))
            .build()
        NotificationHub.notify(context, NotificationHub.notificationId("wa-suggest-${sbn.key}"), notification)
        pendingSuggestions[sbn.key] = sbn
    }

    private fun smartReply(context: Context, title: String, text: String): String? {
        val prefs = LifeStore.prefs(context)
        val key = prefs.getString("ai_key", "").orEmpty()
        val provider = prefs.getString("ai_provider", "gemini").orEmpty()
        if (key.isBlank()) return null
        return try {
            val prompt = "Reply in short natural Hinglish, as the phone owner, to $title: $text. One or two sentences. No medical advice."
            when (provider) {
                "groq" -> postJson(
                    "https://api.groq.com/openai/v1/chat/completions",
                    key,
                    JSONObject().put("model", prefs.getString("ai_model", "llama-3.1-8b-instant"))
                        .put("messages", JSONArray().put(JSONObject().put("role", "user").put("content", prompt)))
                        .toString(),
                    bearer = true
                )
                else -> postJson(
                    "https://generativelanguage.googleapis.com/v1beta/models/${prefs.getString("ai_model", "gemini-2.0-flash")}:generateContent?key=$key",
                    "",
                    JSONObject().put("contents", JSONArray().put(JSONObject().put("parts", JSONArray().put(JSONObject().put("text", prompt))))).toString(),
                    bearer = false
                )
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun postJson(url: String, key: String, body: String, bearer: Boolean): String? {
        val conn = (URL(url).openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = 12_000
            readTimeout = 12_000
            doOutput = true
            setRequestProperty("Content-Type", "application/json")
            if (bearer) setRequestProperty("Authorization", "Bearer $key")
        }
        conn.outputStream.use { it.write(body.toByteArray()) }
        val text = conn.inputStream.bufferedReader().use { it.readText() }
        conn.disconnect()
        val json = JSONObject(text)
        val gemini = json.optJSONArray("candidates")?.optJSONObject(0)?.optJSONObject("content")
            ?.optJSONArray("parts")?.optJSONObject(0)?.optString("text")
        val groq = json.optJSONArray("choices")?.optJSONObject(0)?.optJSONObject("message")?.optString("content")
        return (gemini ?: groq)?.trim()?.take(240)
    }

    val pendingSuggestions = mutableMapOf<String, StatusBarNotification>()
}
