package ai.shadow.companion

import android.Manifest
import android.app.Notification
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.location.Geocoder
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale
import kotlin.concurrent.thread

class LocationTimelineService : Service(), LocationListener {
    private var manager: LocationManager? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            LocationStore.setEnabled(this, false)
            stopSelf()
            return START_NOT_STICKY
        }
        if (!hasPermission()) {
            stopSelf()
            return START_NOT_STICKY
        }
        LocationStore.setEnabled(this, true)
        startInForeground()
        startUpdates()
        return START_STICKY
    }

    override fun onDestroy() {
        try {
            manager?.removeUpdates(this)
        } catch (_: Exception) {
        }
        super.onDestroy()
    }

    override fun onLocationChanged(location: Location) {
        thread(name = "shadow-geocode") {
            val geo = reverse(location.latitude, location.longitude)
            LocationStore.record(this, location.latitude, location.longitude, geo.first, geo.second)
            MainActivity.notifyTimeline()
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {
    }

    override fun onProviderEnabled(provider: String) {}
    override fun onProviderDisabled(provider: String) {}

    private fun startUpdates() {
        manager = getSystemService(LocationManager::class.java)
        val fine = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        val provider = when {
            fine && manager?.isProviderEnabled(LocationManager.GPS_PROVIDER) == true -> LocationManager.GPS_PROVIDER
            manager?.isProviderEnabled(LocationManager.NETWORK_PROVIDER) == true -> LocationManager.NETWORK_PROVIDER
            else -> LocationManager.PASSIVE_PROVIDER
        }
        try {
            manager?.requestLocationUpdates(provider, 5 * 60_000L, 80f, this)
            manager?.getLastKnownLocation(provider)?.let { onLocationChanged(it) }
        } catch (_: SecurityException) {
            stopSelf()
        }
    }

    private fun reverse(lat: Double, lon: Double): Pair<String, String> {
        try {
            if (Geocoder.isPresent()) {
                val geocoder = Geocoder(this, Locale("en", "IN"))
                @Suppress("DEPRECATION")
                val list = geocoder.getFromLocation(lat, lon, 1)
                val addr = list?.firstOrNull()
                if (addr != null) {
                    val place = addr.getAddressLine(0) ?: listOfNotNull(addr.featureName, addr.locality).joinToString(", ")
                    val city = addr.locality ?: addr.subAdminArea ?: addr.adminArea ?: ""
                    if (place.isNotBlank()) return place to city
                }
            }
        } catch (_: Exception) {
        }
        return nominatim(lat, lon)
    }

    private fun nominatim(lat: Double, lon: Double): Pair<String, String> {
        return try {
            val url = URL("https://nominatim.openstreetmap.org/reverse?lat=$lat&lon=$lon&format=json&zoom=16&addressdetails=1")
            val conn = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 10_000
                readTimeout = 10_000
                setRequestProperty("User-Agent", "SHADOW-v7.2/1.0 (https://github.com/ymparmar/SHADOW)")
                setRequestProperty("Accept", "application/json")
            }
            val text = conn.inputStream.bufferedReader().use { it.readText() }
            conn.disconnect()
            val json = JSONObject(text)
            val address = json.optJSONObject("address")
            val city = address?.optString("city").orEmpty()
                .ifBlank { address?.optString("town").orEmpty() }
                .ifBlank { address?.optString("village").orEmpty() }
            json.optString("display_name").ifBlank { "$lat, $lon" } to city
        } catch (_: Exception) {
            "$lat, $lon" to ""
        }
    }

    private fun hasPermission(): Boolean {
        val fine = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        val coarse = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
        return fine || coarse
    }

    private fun startInForeground() {
        NotificationHub.ensureChannels(this)
        val notification: Notification = NotificationCompat.Builder(this, NotificationHub.CHANNEL_ALERTS)
            .setSmallIcon(R.drawable.ic_stat_shadow)
            .setContentTitle("SHADOW Timeline")
            .setContentText("Recording place visits on this phone. Updates are spaced out to save battery.")
            .setOngoing(true)
            .setSilent(true)
            .setContentIntent(NotificationHub.launchIntent(this, 7203))
            .build()
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(7203, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION)
        } else {
            startForeground(7203, notification)
        }
    }

    companion object {
        const val ACTION_STOP = "ai.shadow.companion.TIMELINE_STOP"

        fun start(context: Context) {
            val intent = Intent(context, LocationTimelineService::class.java)
            ContextCompat.startForegroundService(context, intent)
        }

        fun stop(context: Context) {
            LocationStore.setEnabled(context, false)
            context.stopService(Intent(context, LocationTimelineService::class.java))
        }
    }
}
