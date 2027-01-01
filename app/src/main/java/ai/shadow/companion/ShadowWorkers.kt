package ai.shadow.companion

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

class AutoTradeWatchdogWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val app = applicationContext
        val state = AutoTradeStore.snapshot(app)
        val auto = state.optBoolean("auto", false)
        val open = state.optJSONArray("positions")?.length() ?: 0
        if (!auto && open == 0) return Result.success()
        val lastScan = state.optLong("lastScanAt", 0L)
        if (!AutoTradeStore.isRunning(app)) {
            AutoTradeController.start(app)
        }
        if (AutoTradeWatch.isScanStale(lastScan)) {
            val live = state.optBoolean("liveMode", false)
            sendTradeTelegram(app, state, AutoTradeWatch.staleMessage(live, lastScan))
            runCatching { AutoTradeEngine.runCycle(app) }
            AutoTradeController.start(app)
        }
        maybeHoldHeartbeat(app)
        return Result.success()
    }
}

class ReportScheduleWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val app = applicationContext
        if (UpiAlertStore.dailySummaryEnabled(app)) {
            UpiSummaryScheduler.showNow(app, reason = "workmanager")
        }
        if (ExpenseStore.autoReports(app) && UpiAlertStore.telegramReady(app)) {
            val day = IstCalendar.dayKey()
            val month = IstCalendar.monthKey()
            if (ExpenseStore.lastDaily(app) != day) {
                AutoTradeHttp.sendTelegram(
                    UpiAlertStore.telegramToken(app),
                    UpiAlertStore.telegramChatId(app),
                    ExpenseStore.formatReport(app, "day", day)
                )
                ExpenseStore.markDaily(app, day)
            }
            val dayOfMonth = java.time.Instant.now().atZone(IstCalendar.ZONE).dayOfMonth
            if ((dayOfMonth == 1 || dayOfMonth >= 28) && ExpenseStore.lastMonthly(app) != month) {
                AutoTradeHttp.sendTelegram(
                    UpiAlertStore.telegramToken(app),
                    UpiAlertStore.telegramChatId(app),
                    ExpenseStore.formatReport(app, "month", month)
                )
                ExpenseStore.markMonthly(app, month)
            }
        }
        ShadowWorkScheduler.scheduleReports(app)
        return Result.success()
    }
}

class LifeRefreshWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val app = applicationContext
        runCatching { AppUsageCollector.snapshot(app) }
        runCatching { HealthConnectReader.refresh(app) }
        runCatching { SleepSignals.register(app) }
        runCatching { PassiveCollector.snapshot(app) }
        runCatching { PiDelivery.tick(app) }
        if (LifeStore.prefs(app).getBoolean("evening_report", false)) {
            val hour = java.time.ZonedDateTime.now(IstCalendar.ZONE).hour
            val day = IstCalendar.dayKey()
            if (hour >= 21 && LifeStore.prefs(app).getString("evening_sent", "") != day) {
                val snap = LifeSnapshot.build(app)
                val usage = snap.optJSONObject("usage")
                val mood = snap.optJSONObject("mood")
                val text = "Screen ${usage?.optInt("todayMin") ?: 0} min · mood estimate ${mood?.optString("label") ?: "not ready"}"
                NotificationHub.showAlert(app, "life-evening-$day", "SHADOW evening report", text)
                LifeStore.prefs(app).edit().putString("evening_sent", day).apply()
            }
        }
        return Result.success()
    }
}

class CatalogRefreshWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        return try {
            var text = fetchSnapshot("https://shadow-v2-kohl.vercel.app/api/learn/snapshot")
            var json = JSONObject(text)
            if (snapshotNeedsRefresh(json)) {
                text = fetchSnapshot("https://shadow-v2-kohl.vercel.app/api/learn/snapshot?refresh=1")
                json = JSONObject(text)
            }
            if (json.optString("generatedAt").isNotBlank()) {
                LearnSnapshotStore.save(applicationContext, text)
            }
            Result.success()
        } catch (_: Exception) {
            Result.retry()
        }
    }

    private fun fetchSnapshot(url: String): String {
        val conn = (URL(url).openConnection() as HttpURLConnection).apply {
            connectTimeout = 20_000
            readTimeout = 90_000
            setRequestProperty("Accept", "application/json")
            setRequestProperty("User-Agent", "SHADOW-Android/8.1")
        }
        return try {
            conn.inputStream.bufferedReader().use { it.readText() }
        } finally {
            conn.disconnect()
        }
    }

    private fun snapshotNeedsRefresh(json: JSONObject): Boolean {
        if (json.optBoolean("stale") || json.optBoolean("refreshDue")) return true
        val generated = json.optString("generatedAt")
        if (generated.isBlank()) return true
        val at = runCatching { java.time.Instant.parse(generated).toEpochMilli() }.getOrDefault(0L)
        return at <= 0L || System.currentTimeMillis() - at >= 36L * 60L * 60L * 1000L
    }
}

object LearnSnapshotStore {
    private const val PREFS = "shadow_learn_snapshot_v79"
    fun save(context: Context, json: String) {
        context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().putString("snapshot", json).apply()
    }
    fun read(context: Context): String =
        context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString("snapshot", "") ?: ""
}

private fun sendTradeTelegram(context: Context, state: JSONObject, text: String) {
    val token = state.optString("telegramToken")
    val chat = state.optString("telegramChatId")
    if (token.isBlank() || chat.isBlank()) return
    AutoTradeHttp.sendTelegram(token, chat, text)
}

fun maybeHoldHeartbeat(context: Context, now: Long = System.currentTimeMillis()) {
    val state = AutoTradeStore.snapshot(context)
    val last = AutoTradeStore.lastHoldAlertAt(context)
    if (!AutoTradeWatch.shouldSendHold(state, last, now)) return
    val message = AutoTradeWatch.holdMessage(state, now) ?: return
    sendTradeTelegram(context, state, message)
    AutoTradeStore.markHoldAlert(context, now)
}
