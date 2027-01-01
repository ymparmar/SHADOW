package ai.shadow.companion

import android.content.Context
import androidx.work.Constraints
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit

object PiTelegramScheduler {
    private const val WORK = "shadow-telegram-poll"

    fun schedule(context: Context) {
        if (!PiTelegramStore.ready(context)) return
        val request = OneTimeWorkRequestBuilder<TelegramPollWorker>()
            .setInitialDelay(1, TimeUnit.MINUTES)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .build()
        WorkManager.getInstance(context.applicationContext).enqueueUniqueWork(
            WORK,
            ExistingWorkPolicy.REPLACE,
            request
        )
    }
}

class TelegramPollWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val app = applicationContext
        runCatching { PiTelegram.poll(app) }
        PiTelegramScheduler.schedule(app)
        return Result.success()
    }
}
