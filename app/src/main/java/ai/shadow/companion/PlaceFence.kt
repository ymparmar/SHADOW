package ai.shadow.companion

import android.Manifest
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import androidx.core.content.ContextCompat
import com.google.android.gms.location.Geofence
import com.google.android.gms.location.GeofencingEvent
import com.google.android.gms.location.GeofencingRequest
import com.google.android.gms.location.LocationServices

object PlaceFence {
    fun set(context: Context, id: String, lat: Double, lon: Double, transition: String, title: String): String {
        val fine = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        if (!fine) return "denied"
        LifeStore.prefs(context).edit().putString("fence_$id", title).apply()
        val type = if (transition == "exit") Geofence.GEOFENCE_TRANSITION_EXIT else Geofence.GEOFENCE_TRANSITION_ENTER
        val fence = Geofence.Builder()
            .setRequestId(id)
            .setCircularRegion(lat, lon, 180f)
            .setExpirationDuration(Geofence.NEVER_EXPIRE)
            .setTransitionTypes(type)
            .build()
        val request = GeofencingRequest.Builder()
            .setInitialTrigger(0)
            .addGeofence(fence)
            .build()
        return try {
            LocationServices.getGeofencingClient(context).addGeofences(request, pending(context))
            "armed"
        } catch (_: SecurityException) {
            "denied"
        }
    }

    fun clear(context: Context, id: String): String {
        LocationServices.getGeofencingClient(context).removeGeofences(listOf(id))
        LifeStore.prefs(context).edit().remove("fence_$id").apply()
        return "cleared"
    }

    private fun pending(context: Context): PendingIntent {
        val intent = Intent(context, PlaceFenceReceiver::class.java)
        return PendingIntent.getBroadcast(
            context,
            86,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE
        )
    }
}

class PlaceFenceReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val event = GeofencingEvent.fromIntent(intent ?: return) ?: return
        if (event.hasError()) return
        val ids = event.triggeringGeofences?.map { it.requestId }.orEmpty()
        ids.forEach { id ->
            val title = LifeStore.prefs(context).getString("fence_$id", "Place reminder") ?: "Place reminder"
            NotificationHub.showAlert(context, "fence-$id", "SHADOW place", title)
            PiTelegram.deliver(context, "live", "Place", title)
        }
    }
}
