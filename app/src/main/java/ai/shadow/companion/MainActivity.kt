package ai.shadow.companion

import android.app.Activity
import android.os.Bundle
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast

class MainActivity : Activity() {
    private lateinit var web: WebView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        web = WebView(this)
        web.settings.javaScriptEnabled = true
        web.settings.domStorageEnabled = true
        web.settings.mediaPlaybackRequiresUserGesture = false
        web.webChromeClient = WebChromeClient()
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, url: String): Boolean {
                val uri = Uri.parse(url)
                return if (uri.host == "ymparmar.github.io") false else {
                    try { startActivity(Intent(Intent.ACTION_VIEW, uri)) } catch (_: Exception) {}
                    true
                }
            }
        }
        web.addJavascriptInterface(DeviceBridge(), "ShadowDevice")
        setContentView(web)
        web.loadUrl("https://ymparmar.github.io/SHADOW/")
    }

    inner class DeviceBridge {
        private val allowedApps = mapOf(
            "whatsapp" to "com.whatsapp",
            "instagram" to "com.instagram.android",
            "youtube" to "com.google.android.youtube",
            "chrome" to "com.android.chrome",
            "spotify" to "com.spotify.music"
        )

        @JavascriptInterface fun openApp(appKey: String): String {
            val packageName = allowedApps[appKey.lowercase()] ?: return "This app is not on SHADOW's approved list."
            return try {
                val launch = packageManager.getLaunchIntentForPackage(packageName) ?: return "App not installed."
                startActivity(launch)
                "Opened $appKey"
            } catch (_: Exception) { "Could not open $appKey" }
        }

        @JavascriptInterface fun searchSpotify(query: String): String {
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
                } catch (_: Exception) { "Could not open Spotify search." }
            }
        }

        @JavascriptInterface fun searchYouTube(query: String): String {
            val safe = query.trim()
            if (safe.isEmpty()) return "Tell me what to search for."
            return try {
                val intent = Intent(Intent.ACTION_VIEW, Uri.parse("https://www.youtube.com/results?search_query=" + Uri.encode(safe)))
                startActivity(intent)
                "Opening YouTube search for $safe"
            } catch (_: Exception) { "Could not open YouTube." }
        }

        @JavascriptInterface fun openSettings(section: String): String {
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
            return try { startActivity(Intent(action)); "Opening $section settings" }
            catch (_: Exception) { "Could not open settings." }
        }

        @JavascriptInterface fun openDialer(number: String): String {
            val safeNumber = number.filter { it.isDigit() || it == '+' }
            return try { startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:$safeNumber"))); "Opening dialer" }
            catch (_: Exception) { "Could not open dialer." }
        }

        @JavascriptInterface fun openWhatsApp(number: String, message: String) {
            val digits = number.filter { it.isDigit() }
            val url = "https://wa.me/$digits?text=" + Uri.encode(message)
            runOnUiThread { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
        }

        @JavascriptInterface fun toast(message: String) {
            runOnUiThread { Toast.makeText(this@MainActivity, message.take(120), Toast.LENGTH_SHORT).show() }
        }
    }
}
