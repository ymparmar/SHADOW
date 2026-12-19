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
        web.webViewClient = WebViewClient()
        web.webChromeClient = WebChromeClient()
        web.addJavascriptInterface(DeviceBridge(), "ShadowDevice")
        setContentView(web)
        web.loadUrl("https://ymparmar.github.io/SHADOW/")
    }
    inner class DeviceBridge {
        @JavascriptInterface fun openApp(packageName: String): String {
            return try {
                val launch = packageManager.getLaunchIntentForPackage(packageName) ?: return "App not found"
                launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                startActivity(launch)
                "Opened"
            } catch (e: Exception) { "Could not open app" }
        }
        @JavascriptInterface fun openAccessibilitySettings() {
            runOnUiThread { startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)) }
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
