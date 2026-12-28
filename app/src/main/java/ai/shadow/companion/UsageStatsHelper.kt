package ai.shadow.companion

import android.app.AppOpsManager
import android.app.usage.NetworkStats
import android.app.usage.NetworkStatsManager
import android.content.Context
import android.net.ConnectivityManager
import android.os.Process
import org.json.JSONObject
import java.util.Calendar
import java.util.TimeZone

object UsageStatsHelper {
    fun hasPermission(context: Context): Boolean {
        val appOps = context.getSystemService(AppOpsManager::class.java) ?: return false
        val mode = appOps.checkOpNoThrow(
            AppOpsManager.OPSTR_GET_USAGE_STATS,
            Process.myUid(),
            context.packageName
        )
        return mode == AppOpsManager.MODE_ALLOWED
    }

    fun snapshot(context: Context): JSONObject {
        val allowed = hasPermission(context)
        val json = JSONObject()
            .put("hasPermission", allowed)
            .put("source", "NetworkStatsManager")
        if (!allowed) {
            return json
                .put("todayMobileBytes", 0)
                .put("todayWifiBytes", 0)
                .put("cycleMobileBytes", 0)
                .put("cycleWifiBytes", 0)
                .put("avgDailyMobileGb", 0)
        }
        val zone = TimeZone.getTimeZone("Asia/Kolkata")
        val now = System.currentTimeMillis()
        val startToday = Calendar.getInstance(zone).apply {
            set(Calendar.HOUR_OF_DAY, 0)
            set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }.timeInMillis
        val startCycle = now - 30L * 24 * 60 * 60 * 1000
        val todayMobile = queryBytes(context, ConnectivityManager.TYPE_MOBILE, startToday, now)
        val todayWifi = queryBytes(context, ConnectivityManager.TYPE_WIFI, startToday, now)
        val cycleMobile = queryBytes(context, ConnectivityManager.TYPE_MOBILE, startCycle, now)
        val cycleWifi = queryBytes(context, ConnectivityManager.TYPE_WIFI, startCycle, now)
        val avgDaily = cycleMobile / 30.0 / (1024.0 * 1024.0 * 1024.0)
        return json
            .put("todayMobileBytes", todayMobile)
            .put("todayWifiBytes", todayWifi)
            .put("cycleMobileBytes", cycleMobile)
            .put("cycleWifiBytes", cycleWifi)
            .put("todayMobileGb", bytesToGb(todayMobile))
            .put("todayWifiGb", bytesToGb(todayWifi))
            .put("cycleMobileGb", bytesToGb(cycleMobile))
            .put("cycleWifiGb", bytesToGb(cycleWifi))
            .put("avgDailyMobileGb", avgDaily)
            .put("fetchedAt", now)
    }

    private fun queryBytes(context: Context, networkType: Int, start: Long, end: Long): Long {
        return try {
            val manager = context.getSystemService(NetworkStatsManager::class.java) ?: return 0L
            val bucket: NetworkStats.Bucket = manager.querySummaryForDevice(networkType, null, start, end)
            (bucket.rxBytes + bucket.txBytes).coerceAtLeast(0L)
        } catch (_: Exception) {
            0L
        }
    }

    private fun bytesToGb(bytes: Long): Double = bytes / (1024.0 * 1024.0 * 1024.0)
}
