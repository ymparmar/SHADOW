package ai.shadow.companion

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.time.ZonedDateTime

object PiTelegram {
    fun start(context: Context) {
        if (!PiTelegramStore.ready(context)) return
        PiTelegramScheduler.schedule(context)
    }

    fun deliver(context: Context, kind: String, title: String, body: String, important: Boolean = false) {
        if (!PiTelegramStore.ready(context) || !PiTelegramStore.toggle(context, kind)) return
        val quiet = quietNow()
        if (kind == "live" || kind == "nudge") {
            val allowed = PiTelegramFormat.allowLive(
                System.currentTimeMillis(),
                PiTelegramStore.lastLiveAt(context),
                quiet,
                important
            )
            if (!allowed) return
            PiTelegramStore.markLive(context)
        } else if (quiet && !important && kind != "inbox") {
            return
        }
        val html = PiTelegramFormat.format(
            title = title,
            doing = doing(context),
            should = nextStep(context),
            scores = scores(context),
            lines = listOf(body)
        )
        enqueue(context, kind, html, photo = kind == "weekly" || kind == "wrapped" || kind == "evening")
        flush(context)
    }

    fun poll(context: Context) {
        if (PiTelegramStore.token(context).isBlank()) return
        flush(context)
        if (!PiTelegramStore.ready(context)) return
        val token = PiTelegramStore.token(context)
        val hook = call(token, "getWebhookInfo", JSONObject())
        val webhook = hook.optJSONObject("result")?.optString("url").orEmpty()
        if (webhook.isNotBlank()) {
            PiTelegramStore.note(context, "last_error", "A webhook is already set on this bot, so SHADOW will keep sending and will not poll getUpdates.")
            return
        }
        val payload = JSONObject()
            .put("offset", PiTelegramStore.offset(context))
            .put("timeout", 0)
            .put("limit", 20)
            .put("allowed_updates", JSONArray().put("message").put("callback_query"))
        val updates = call(token, "getUpdates", payload)
        if (!updates.optBoolean("ok")) {
            PiTelegramStore.note(context, "last_error", updates.optString("description"))
            return
        }
        val rows = updates.optJSONArray("result") ?: JSONArray()
        var maxId = PiTelegramStore.offset(context)
        val primed = PiTelegramStore.primed(context)
        for (i in 0 until rows.length()) {
            val update = rows.optJSONObject(i) ?: continue
            maxId = maxOf(maxId, update.optLong("update_id") + 1)
            if (!primed) continue
            update.optJSONObject("callback_query")?.let { handleCallback(context, it) }
            update.optJSONObject("message")?.let { handleMessage(context, it) }
        }
        PiTelegramStore.setOffset(context, maxId)
        if (!primed) PiTelegramStore.setPrimed(context)
        maybeWrapped(context)
    }

    fun flush(context: Context) {
        if (!PiTelegramStore.ready(context)) return
        val rows = PiTelegramStore.queue(context)
        val kept = JSONArray()
        val now = System.currentTimeMillis()
        for (i in 0 until rows.length()) {
            val item = rows.optJSONObject(i) ?: continue
            if (item.optLong("nextAt") > now) {
                kept.put(item)
                continue
            }
            val result = sendItem(context, item)
            if (result.optBoolean("ok")) continue
            val attempt = item.optInt("attempt") + 1
            if (attempt >= 8) continue
            val retryAfter = result.optJSONObject("parameters")?.optInt("retry_after")
            item.put("attempt", attempt)
            item.put("nextAt", now + PiTelegramFormat.retryDelayMs(attempt, retryAfter))
            kept.put(item)
            PiTelegramStore.note(context, "last_error", result.optString("description", "Telegram send failed."))
        }
        PiTelegramStore.saveQueue(context, kept)
    }

    private fun handleMessage(context: Context, message: JSONObject) {
        val chat = message.optJSONObject("chat")?.optLong("id")?.toString().orEmpty()
        if (chat.isBlank()) return
        if (chat != PiTelegramStore.chatId(context)) return
        val text = message.optString("text")
        val command = PiTelegramFormat.command(text)
        if (command.isBlank()) return
        val reply = when (command) {
            "now" -> snapshotMessage(context, "Now")
            "today" -> snapshotMessage(context, "Today")
            "next" -> PiTelegramFormat.format("Next step", should = nextStep(context), lines = listOf(doing(context)))
            "week" -> weekMessage(context)
            "sleep" -> sleepMessage(context)
            else -> snapshotMessage(context, "P.I.")
        }
        sendNow(context, "live", reply, buttons = true, photo = false, force = true)
    }

    private fun handleCallback(context: Context, query: JSONObject) {
        val id = query.optString("id")
        val data = query.optString("data")
        val token = PiTelegramStore.token(context)
        call(token, "answerCallbackQuery", JSONObject().put("callback_query_id", id).put("text", "SHADOW"))
        val parts = data.split(":")
        val action = parts.getOrNull(0).orEmpty()
        val rule = parts.getOrNull(1).orEmpty()
        val reply = when (action) {
            "apply" -> PiNativeActions.apply(context, rule)
            "snooze" -> PiNativeActions.snooze(context, rule)
            "undo" -> PiNativeActions.undo(context, rule)
            else -> "Unknown button."
        }
        sendNow(context, "actions", PiTelegramFormat.format("Action", lines = listOf(reply)), buttons = false, photo = false, force = true)
    }

    private fun enqueue(context: Context, kind: String, html: String, photo: Boolean) {
        PiTelegramStore.enqueue(
            context,
            JSONObject()
                .put("kind", kind)
                .put("html", html)
                .put("photo", photo)
                .put("attempt", 0)
                .put("nextAt", 0)
                .put("buttons", kind == "nudge" || kind == "actions" || kind == "live")
        )
    }

    private fun sendNow(context: Context, kind: String, html: String, buttons: Boolean, photo: Boolean, force: Boolean) {
        if (!force && !PiTelegramStore.toggle(context, kind)) return
        val item = JSONObject().put("html", html).put("photo", photo).put("buttons", buttons)
        val result = sendItem(context, item)
        if (!result.optBoolean("ok")) {
            item.put("attempt", 1).put("nextAt", System.currentTimeMillis() + PiTelegramFormat.retryDelayMs(1, result.optJSONObject("parameters")?.optInt("retry_after")))
            PiTelegramStore.enqueue(context, item)
        }
    }

    private fun sendItem(context: Context, item: JSONObject): JSONObject {
        val token = PiTelegramStore.token(context)
        val chat = PiTelegramStore.chatId(context)
        if (token.isBlank() || chat.isBlank()) return JSONObject().put("ok", false).put("description", "not connected")
        if (item.optBoolean("photo")) {
            val photo = sendPhoto(token, chat, item.optString("html"), storyPng(context))
            if (photo.optBoolean("ok")) return photo
        }
        val body = JSONObject()
            .put("chat_id", chat)
            .put("text", item.optString("html"))
            .put("parse_mode", "HTML")
            .put("disable_web_page_preview", true)
        if (item.optBoolean("buttons")) body.put("reply_markup", keyboard())
        return call(token, "sendMessage", body)
    }

    private fun keyboard(): JSONObject {
        val row = JSONArray()
            .put(JSONObject().put("text", "Apply").put("callback_data", "apply:next"))
            .put(JSONObject().put("text", "Snooze").put("callback_data", "snooze:next"))
            .put(JSONObject().put("text", "Undo").put("callback_data", "undo:last"))
        return JSONObject().put("inline_keyboard", JSONArray().put(row))
    }

    private fun snapshotMessage(context: Context, title: String): String {
        val snap = LifeSnapshot.build(context)
        val diary = snap.optJSONObject("auto")?.optString("diary").orEmpty()
        val collecting = if (diary.isBlank()) "Collecting data. P.I. has no recorded day yet." else ""
        return PiTelegramFormat.format(
            title = title,
            doing = doing(context),
            should = nextStep(context),
            scores = scores(context),
            lines = listOfNotNull(diary.ifBlank { null }),
            collecting = collecting
        )
    }

    private fun weekMessage(context: Context): String {
        val week = LifeSnapshot.build(context).optJSONObject("sleepWeek")
        val nights = week?.optInt("nights") ?: 0
        if (nights < 3) {
            return PiTelegramFormat.format("Week", collecting = "Collecting data. Weekly report needs 3 recorded nights.")
        }
        return PiTelegramFormat.format(
            "Week",
            scores = scores(context),
            lines = listOf("Sleep averaged ${week?.optInt("averageMin")} min across $nights nights.")
        )
    }

    private fun sleepMessage(context: Context): String {
        val nights = LifeSnapshot.build(context).optJSONArray("sleep") ?: JSONArray()
        if (nights.length() == 0) {
            return PiTelegramFormat.format("Sleep", collecting = "Collecting data. No recorded night yet.")
        }
        var total = 0
        for (i in 0 until nights.length()) total += nights.optJSONObject(i)?.optInt("durationMin") ?: 0
        val avg = total / nights.length()
        return PiTelegramFormat.format("Sleep", lines = listOf("Last ${nights.length()} recorded nights average $avg min."))
    }

    private fun doing(context: Context): String {
        val snap = LifeSnapshot.build(context)
        val visit = snap.optJSONArray("visits")?.optJSONObject(0)
        val place = visit?.optString("label")?.ifBlank { visit.optString("place") }.orEmpty()
        val app = snap.optJSONObject("usage")?.optString("topApp").orEmpty()
        return listOf(place, app).filter { it.isNotBlank() }.joinToString(" · ").ifBlank { "Collecting data." }
    }

    private fun nextStep(context: Context): String {
        val suggestion = LifeSnapshot.build(context).optJSONObject("auto")?.optJSONArray("suggestions")?.optJSONObject(0)
        return suggestion?.optString("text")?.ifBlank { null } ?: "Collecting data. The next step appears after a real pattern."
    }

    private fun scores(context: Context): Map<String, Int?> {
        val snap = LifeSnapshot.build(context)
        val sleepMin = snap.optJSONArray("sleep")?.optJSONObject(snap.optJSONArray("sleep")?.length()?.minus(1) ?: 0)?.optInt("durationMin")
        val usage = snap.optJSONObject("usage")
        val steps = snap.optJSONObject("passive")?.opt("steps")
        val sleep = sleepMin?.takeIf { it > 0 }?.let { ((it / 450.0) * 100).toInt().coerceIn(0, 100) }
        val today = usage?.optInt("todayMin") ?: 0
        val social = ((usage?.optDouble("socialShare") ?: 0.0) * today).toInt()
        val focus = if (usage?.optBoolean("hasPermission") == true) (((today - social).coerceAtLeast(0) / 90.0) * 100).toInt().coerceIn(0, 100) else null
        val movement = if (steps is Int) ((steps / 6000.0) * 100).toInt().coerceIn(0, 100) else null
        val parts = listOfNotNull(sleep, focus, movement)
        val balance = if (parts.size >= 2) parts.average().toInt() else null
        return mapOf("sleep" to sleep, "focus" to focus, "movement" to movement, "balance" to balance)
    }

    private fun storyPng(context: Context): ByteArray {
        val bitmap = Bitmap.createBitmap(1080, 1350, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        canvas.drawColor(Color.parseColor("#070814"))
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.parseColor("#F4F1EA") }
        paint.textSize = 54f
        canvas.drawText("SHADOW P.I.", 72f, 140f, paint)
        paint.textSize = 40f
        canvas.drawText(doing(context).take(42), 72f, 280f, paint)
        val scores = scores(context)
        var y = 420f
        listOf("sleep", "focus", "movement", "balance").forEach { key ->
            canvas.drawText("$key ${PiTelegramFormat.scoreBar(scores[key])}", 72f, y, paint)
            y += 80f
        }
        canvas.drawText(nextStep(context).take(42), 72f, y + 40f, paint)
        val out = ByteArrayOutputStream()
        bitmap.compress(Bitmap.CompressFormat.PNG, 100, out)
        bitmap.recycle()
        return out.toByteArray()
    }

    private fun maybeWrapped(context: Context) {
        if (!PiTelegramStore.toggle(context, "wrapped")) return
        val now = ZonedDateTime.now(IstCalendar.ZONE)
        if (now.dayOfMonth != 1 || now.hour < 10) return
        val month = IstCalendar.dayKey().take(7)
        val prefs = PiTelegramStore.prefs(context)
        if (prefs.getString("sent_wrapped", "") == month) return
        deliver(context, "wrapped", "Monthly Wrapped", weekMessage(context).replace(Regex("<[^>]+>"), " "))
        prefs.edit().putString("sent_wrapped", month).apply()
    }

    private fun quietNow(): Boolean {
        val hour = ZonedDateTime.now(IstCalendar.ZONE).hour
        return hour >= 23 || hour < 7
    }

    private fun call(token: String, method: String, body: JSONObject): JSONObject {
        return try {
            val url = URL("https://api.telegram.org/bot${URLEncoder.encode(token, "UTF-8")}/$method")
            val conn = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = 12_000
                readTimeout = 12_000
                doOutput = true
                setRequestProperty("Content-Type", "application/json; charset=utf-8")
            }
            conn.outputStream.use { it.write(body.toString().toByteArray()) }
            val text = (if (conn.responseCode in 200..299) conn.inputStream else conn.errorStream)
                ?.bufferedReader()?.use { it.readText() }.orEmpty()
            conn.disconnect()
            JSONObject(text.ifBlank { "{\"ok\":false,\"description\":\"empty\"}" })
        } catch (error: Exception) {
            JSONObject().put("ok", false).put("description", error.message ?: "offline")
        }
    }

    private fun sendPhoto(token: String, chat: String, caption: String, png: ByteArray): JSONObject {
        return try {
            val boundary = "shadow${System.currentTimeMillis()}"
            val url = URL("https://api.telegram.org/bot${URLEncoder.encode(token, "UTF-8")}/sendPhoto")
            val conn = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = 15_000
                readTimeout = 15_000
                doOutput = true
                setRequestProperty("Content-Type", "multipart/form-data; boundary=$boundary")
            }
            conn.outputStream.use { out ->
                fun field(name: String, value: String) {
                    out.write("--$boundary\r\nContent-Disposition: form-data; name=\"$name\"\r\n\r\n$value\r\n".toByteArray())
                }
                field("chat_id", chat)
                field("caption", caption.take(900))
                field("parse_mode", "HTML")
                out.write("--$boundary\r\nContent-Disposition: form-data; name=\"photo\"; filename=\"story.png\"\r\nContent-Type: image/png\r\n\r\n".toByteArray())
                out.write(png)
                out.write("\r\n--$boundary--\r\n".toByteArray())
            }
            val text = (if (conn.responseCode in 200..299) conn.inputStream else conn.errorStream)
                ?.bufferedReader()?.use { it.readText() }.orEmpty()
            conn.disconnect()
            JSONObject(text.ifBlank { "{\"ok\":false}" })
        } catch (error: Exception) {
            JSONObject().put("ok", false).put("description", error.message ?: "offline")
        }
    }
}
