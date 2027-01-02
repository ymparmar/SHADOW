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

    fun snapshot(context: Context, cycleStartMs: Long? = null): JSONObject {
        val allowed = hasPermission(context)
        val json = JSONObject()
            .put("hasPermission", allowed)
            .put("source", "NetworkStatsManager")
        if (!allowed) {
            return json
                .put("queryOk", false)
                .put("unavailable", true)
        }
        val zone = TimeZone.getTimeZone("Asia/Kolkata")
        val now = System.currentTimeMillis()
        val startToday = Calendar.getInstance(zone).apply {
            set(Calendar.HOUR_OF_DAY, 0)
            set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }.timeInMillis
        val todayMobile = queryBytes(context, ConnectivityManager.TYPE_MOBILE, startToday, now)
        val todayWifi = queryBytes(context, ConnectivityManager.TYPE_WIFI, startToday, now)
        val cycleStart = cycleStartMs?.takeIf { it > 0L && it < now }
        val cycleMobile = if (cycleStart != null) queryBytes(context, ConnectivityManager.TYPE_MOBILE, cycleStart, now) else null
        val cycleWifi = if (cycleStart != null) queryBytes(context, ConnectivityManager.TYPE_WIFI, cycleStart, now) else null
        val queryOk = todayMobile != null && todayWifi != null && (cycleStart == null || (cycleMobile != null && cycleWifi != null))
        json.put("queryOk", queryOk).put("unavailable", !queryOk).put("fetchedAt", now)
        if (todayMobile != null) json.put("todayMobileBytes", todayMobile).put("todayMobileGb", bytesToGb(todayMobile))
        if (todayWifi != null) json.put("todayWifiBytes", todayWifi).put("todayWifiGb", bytesToGb(todayWifi))
        if (cycleStart != null) {
            json.put("cycleStartMs", cycleStart)
            json.put("cycleKnown", true)
            if (cycleMobile != null) json.put("cycleMobileBytes", cycleMobile).put("cycleMobileGb", bytesToGb(cycleMobile))
            if (cycleWifi != null) json.put("cycleWifiBytes", cycleWifi).put("cycleWifiGb", bytesToGb(cycleWifi))
        } else {
            json.put("cycleKnown", false)
        }
        return json
    }

    private fun queryBytes(context: Context, networkType: Int, start: Long, end: Long): Long? {
        return try {
            val manager = context.getSystemService(NetworkStatsManager::class.java) ?: return null
            val bucket: NetworkStats.Bucket = manager.querySummaryForDevice(networkType, null, start, end)
            (bucket.rxBytes + bucket.txBytes).coerceAtLeast(0L)
        } catch (_: Exception) {
            null
        }
    }

    private fun bytesToGb(bytes: Long): Double = bytes / (1024.0 * 1024.0 * 1024.0)
}
