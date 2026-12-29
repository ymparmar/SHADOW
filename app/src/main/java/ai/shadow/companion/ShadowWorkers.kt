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

class CatalogRefreshWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        return try {
            val url = URL("https://shadow-v2-kohl.vercel.app/api/learn/snapshot")
            val conn = (url.openConnection() as HttpURLConnection).apply {
                connectTimeout = 20_000
                readTimeout = 30_000
                setRequestProperty("Accept", "application/json")
                setRequestProperty("User-Agent", "SHADOW-Android/7.9")
            }
            val text = conn.inputStream.bufferedReader().use { it.readText() }
            conn.disconnect()
            val json = JSONObject(text)
            if (json.optString("generatedAt").isNotBlank()) {
                LearnSnapshotStore.save(applicationContext, text)
            }
            Result.success()
        } catch (_: Exception) {
            Result.retry()
        }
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
