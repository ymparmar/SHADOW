package ai.shadow.companion

import android.content.Context
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import java.util.concurrent.TimeUnit

object ShadowWorkScheduler {
    private const val WATCHDOG = "shadow-autotrade-watchdog"
    private const val REPORTS = "shadow-daily-reports"
    private const val CATALOG = "shadow-learn-catalog"
    private const val LIFE = "shadow-life-refresh"

    fun scheduleAll(context: Context) {
        val app = context.applicationContext
        scheduleWatchdog(app)
        scheduleReports(app)
        scheduleCatalog(app)
        scheduleLife(app)
    }

    fun scheduleLife(context: Context) {
        val request = PeriodicWorkRequestBuilder<LifeRefreshWorker>(30, TimeUnit.MINUTES).build()
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(
            LIFE,
            ExistingPeriodicWorkPolicy.UPDATE,
            request
        )
    }

    fun scheduleWatchdog(context: Context) {
        val request = PeriodicWorkRequestBuilder<AutoTradeWatchdogWorker>(15, TimeUnit.MINUTES)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .build()
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(
            WATCHDOG,
            ExistingPeriodicWorkPolicy.UPDATE,
            request
        )
    }

    fun scheduleCatalog(context: Context) {
        val request = PeriodicWorkRequestBuilder<CatalogRefreshWorker>(1, TimeUnit.DAYS)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .build()
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(
            CATALOG,
            ExistingPeriodicWorkPolicy.UPDATE,
            request
        )
    }

    fun scheduleReports(context: Context) {
        val delay = IstCalendar.millisUntilHourIst(21).coerceAtLeast(15_000L)
        val request = OneTimeWorkRequestBuilder<ReportScheduleWorker>()
            .setInitialDelay(delay, TimeUnit.MILLISECONDS)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .build()
        WorkManager.getInstance(context).enqueueUniqueWork(
            REPORTS,
            ExistingWorkPolicy.REPLACE,
            request
        )
    }
}
