package ai.shadow.companion

import android.Manifest
import android.app.Activity
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.Settings
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat

class MainActivity : Activity() {
    private lateinit var web: WebView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        ensureNotificationChannel()
        requestRuntimePermissions()

        web = WebView(this)
        web.settings.javaScriptEnabled = true
        web.settings.domStorageEnabled = true
        web.settings.mediaPlaybackRequiresUserGesture = false
        web.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) {
                runOnUiThread { request.grant(request.resources) }
            }
        }
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, url: String): Boolean {
                val uri = Uri.parse(url)
                val host = uri.host ?: ""
                val scheme = uri.scheme ?: ""
                val stayInApp = host == "ymparmar.github.io" || host.endsWith(".vercel.app") || host == "localhost"
                return if (stayInApp && (scheme == "https" || scheme == "http")) {
                    false
                } else {
                    try {
                        startActivity(Intent(Intent.ACTION_VIEW, uri))
                    } catch (_: Exception) {
                    }
                    true
                }
            }
        }
        val deviceBridge = DeviceBridge()
        web.addJavascriptInterface(deviceBridge, "ShadowDevice")
        web.addJavascriptInterface(deviceBridge, "AndroidBridge")
        setContentView(web)
        web.loadUrl("https://ymparmar.github.io/SHADOW/")
    }

    private fun requestRuntimePermissions() {
        val needed = mutableListOf<String>()
        if (Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            needed.add(Manifest.permission.POST_NOTIFICATIONS)
        }
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            needed.add(Manifest.permission.RECORD_AUDIO)
        }
        if (needed.isNotEmpty()) {
            ActivityCompat.requestPermissions(this, needed.toTypedArray(), 42)
        }
    }

    private fun ensureNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = getSystemService(NotificationManager::class.java)
        val channel = NotificationChannel(
            CHANNEL_ID,
            "SHADOW Freeze Reminders",
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "Sticky reminders that stay locked until you mark them done."
            enableVibration(true)
            vibrationPattern = longArrayOf(0, 180, 80, 180)
        }
        manager.createNotificationChannel(channel)
    }

    private fun notificationId(id: String): Int {
        return (id.hashCode() and 0x7fffffff) % 100000 + 1000
    }

    inner class DeviceBridge {
        private val allowedApps = mapOf(
            "whatsapp" to "com.whatsapp",
            "instagram" to "com.instagram.android",
            "youtube" to "com.google.android.youtube",
            "chrome" to "com.android.chrome",
            "spotify" to "com.spotify.music"
        )

        @JavascriptInterface
        fun openApp(appKey: String): String {
            val packageName = allowedApps[appKey.lowercase()] ?: return "This app is not on SHADOW's approved list."
            return try {
                val launch = packageManager.getLaunchIntentForPackage(packageName) ?: return "App not installed."
                startActivity(launch)
                "Opened $appKey"
            } catch (_: Exception) {
                "Could not open $appKey"
            }
        }

        @JavascriptInterface
        fun searchSpotify(query: String): String {
            val safe = query.trim()
            if (safe.isEmpty()) return "Tell me which song or artist to search for."
            return try {
                val spotifyIntent = Intent(Intent.ACTION_VIEW, Uri.parse("spotify:search:" + Uri.encode(safe)))
                startActivity(spotifyIntent)
                "Opening Spotify search for $safe"
            } catch (_: Exception) {
                try {
                    startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://open.spotify.com/search/" + Uri.encode(safe))))
                    "Opening Spotify web search for $safe"
                } catch (_: Exception) {
                    "Could not open Spotify search."
                }
            }
        }

        @JavascriptInterface
        fun searchYouTube(query: String): String {
            val safe = query.trim()
            if (safe.isEmpty()) return "Tell me what to search for."
            return try {
                val intent = Intent(Intent.ACTION_VIEW, Uri.parse("https://www.youtube.com/results?search_query=" + Uri.encode(safe)))
                startActivity(intent)
                "Opening YouTube search for $safe"
            } catch (_: Exception) {
                "Could not open YouTube."
            }
        }

        @JavascriptInterface
        fun openSettings(section: String): String {
            val action = when (section.lowercase()) {
                "wifi" -> Settings.ACTION_WIFI_SETTINGS
                "bluetooth" -> Settings.ACTION_BLUETOOTH_SETTINGS
                "display" -> Settings.ACTION_DISPLAY_SETTINGS
                "sound" -> Settings.ACTION_SOUND_SETTINGS
                "accessibility" -> Settings.ACTION_ACCESSIBILITY_SETTINGS
                "app" -> Settings.ACTION_APPLICATION_SETTINGS
                "main" -> Settings.ACTION_SETTINGS
                else -> return "Unknown settings section."
            }
            return try {
                startActivity(Intent(action))
                "Opening $section settings"
            } catch (_: Exception) {
                "Could not open settings."
            }
        }

        @JavascriptInterface
        fun openDialer(number: String): String {
            val safeNumber = number.filter { it.isDigit() || it == '+' }
            return try {
                startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:$safeNumber")))
                "Opening dialer"
            } catch (_: Exception) {
                "Could not open dialer."
            }
        }

        @JavascriptInterface
        fun openWhatsApp(number: String, message: String) {
            val digits = number.filter { it.isDigit() }
            val url = "https://wa.me/$digits?text=" + Uri.encode(message)
            runOnUiThread { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
        }

        @JavascriptInterface
        fun toast(message: String) {
            runOnUiThread { Toast.makeText(this@MainActivity, message.take(120), Toast.LENGTH_SHORT).show() }
        }

        @JavascriptInterface
        fun showStickyNotification(id: String, title: String, body: String) {
            runOnUiThread {
                ensureNotificationChannel()
                val launch = Intent(this@MainActivity, MainActivity::class.java).apply {
                    flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
                }
                val pending = PendingIntent.getActivity(
                    this@MainActivity,
                    notificationId(id),
                    launch,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                )
                val notification = NotificationCompat.Builder(this@MainActivity, CHANNEL_ID)
                    .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
                    .setContentTitle(title.take(80).ifBlank { "SHADOW Freeze" })
                    .setContentText(body.take(180).ifBlank { "Sticky reminder is locked on." })
                    .setStyle(NotificationCompat.BigTextStyle().bigText(body.take(500)))
                    .setOngoing(true)
                    .setAutoCancel(false)
                    .setOnlyAlertOnce(false)
                    .setPriority(NotificationCompat.PRIORITY_HIGH)
                    .setCategory(NotificationCompat.CATEGORY_REMINDER)
                    .setContentIntent(pending)
                    .setVibrate(longArrayOf(0, 180, 80, 180))
                    .build()
                val manager = getSystemService(NotificationManager::class.java)
                manager.notify(notificationId(id), notification)
                vibratePhone()
            }
        }

        @JavascriptInterface
        fun cancelStickyNotification(id: String) {
            runOnUiThread {
                val manager = getSystemService(NotificationManager::class.java)
                manager.cancel(notificationId(id))
            }
        }

        @JavascriptInterface
        fun vibrate(ms: String) {
            val duration = ms.toLongOrNull()?.coerceIn(20L, 1500L) ?: 80L
            runOnUiThread { vibratePhone(duration) }
        }
    }

    private fun vibratePhone(durationMs: Long = 80L) {
        try {
            if (Build.VERSION.SDK_INT >= 31) {
                val manager = getSystemService(VibratorManager::class.java)
                manager.defaultVibrator.vibrate(VibrationEffect.createOneShot(durationMs, VibrationEffect.DEFAULT_AMPLITUDE))
            } else {
                @Suppress("DEPRECATION")
                val vibrator = getSystemService(VIBRATOR_SERVICE) as Vibrator
                if (Build.VERSION.SDK_INT >= 26) {
                    vibrator.vibrate(VibrationEffect.createOneShot(durationMs, VibrationEffect.DEFAULT_AMPLITUDE))
                } else {
                    @Suppress("DEPRECATION")
                    vibrator.vibrate(durationMs)
                }
            }
        } catch (_: Exception) {
        }
    }

    companion object {
        private const val CHANNEL_ID = "shadow_freeze"
    }
}
