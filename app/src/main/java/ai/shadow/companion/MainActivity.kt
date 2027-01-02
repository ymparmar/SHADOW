package ai.shadow.companion

import android.Manifest
import android.app.Activity
import android.app.AlarmManager
import android.content.Intent
import android.content.pm.PackageManager
import android.speech.RecognizerIntent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.VibrationEffect
import android.os.PowerManager
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.Settings
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat

class MainActivity : Activity() {
    private lateinit var web: WebView
    private var fileCallback: ValueCallback<Array<Uri>>? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        instance = this
        NotificationHub.ensureChannels(this)
        if (UpiAlertStore.dailySummaryEnabled(this)) {
            UpiSummaryScheduler.schedule(this)
        }
        BillReminderScheduler.schedule(this)
        BillReminderScheduler.checkNow(this)
        requestRuntimePermissions()
        handleShareIntent(intent)
        if (LocationStore.isEnabled(this)) {
            LocationTimelineService.start(this)
        }
        ShadowWorkScheduler.scheduleAll(this)
        PiTelegram.start(this)
        LifeMonitor.start(this)
        if (LifeStore.prefs(this).getBoolean("auto_mode", false)) {
            PiDelivery.tick(this)
        }

        web = WebView(this)
        web.settings.javaScriptEnabled = true
        web.settings.domStorageEnabled = true
        web.settings.mediaPlaybackRequiresUserGesture = false
        web.settings.databaseEnabled = true
        web.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) {
                runOnUiThread { request.grant(request.resources) }
            }

            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                fileCallback?.onReceiveValue(null)
                fileCallback = filePathCallback
                return try {
                    val intent = fileChooserParams?.createIntent() ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        type = "*/*"
                    }
                    startActivityForResult(intent, REQ_FILE)
                    true
                } catch (_: Exception) {
                    fileCallback = null
                    false
                }
            }
        }
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, url: String): Boolean {
                val uri = Uri.parse(url)
                val host = uri.host ?: ""
                val scheme = uri.scheme ?: ""
                val stayInApp = scheme == "https" || scheme == "http" || host == "localhost"
                return if (stayInApp) {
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
        web.addJavascriptInterface(deviceBridge, "ShadowNative")
        setContentView(web)
        web.loadUrl("https://ymparmar.github.io/SHADOW/")
    }

    override fun onBackPressed() {
        web.evaluateJavascript("(window.ShadowBack && window.ShadowBack()) ? 'handled' : 'exit'") { result ->
            if (result == null || result.contains("exit")) {
                runOnUiThread { finish() }
            }
        }
    }

    override fun onResume() {
        super.onResume()
        NotificationHub.ensureChannels(this)
        pushPermissionState()
        notifyAutoTransactions()
        notifySmartAlerts()
        BillReminderScheduler.checkNow(this)
        resumeAutoTradeIfNeeded()
        notifyAutoTradeState()
        notifyTimeline()
        pushSharedText()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleShareIntent(intent)
        pushSharedText()
    }

    private fun handleShareIntent(intent: Intent?) {
        if (intent?.action != Intent.ACTION_SEND) return
        val text = intent.getStringExtra(Intent.EXTRA_TEXT)?.trim().orEmpty()
        if (text.isNotBlank()) LocationStore.saveShare(this, text)
    }

    private fun pushSharedText() {
        if (!::web.isInitialized) return
        val text = LocationStore.consumeShare(this)
        if (text.isBlank()) return
        val encoded = org.json.JSONObject.quote(text)
        web.evaluateJavascript(
            "window.ShadowOnSharedText && window.ShadowOnSharedText($encoded);",
            null
        )
    }

    fun pushTimeline() {
        if (!::web.isInitialized) return
        web.evaluateJavascript(
            "window.dispatchEvent(new CustomEvent('shadow:timeline'));",
            null
        )
    }

    private fun resumeAutoTradeIfNeeded() {
        val snapshot = AutoTradeStore.snapshot(this)
        val auto = snapshot.optBoolean("auto", false)
        val open = snapshot.optJSONArray("positions")?.length() ?: 0
        if (auto || open > 0) {
            AutoTradeController.start(this)
        }
    }

    override fun onDestroy() {
        if (instance === this) instance = null
        super.onDestroy()
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQ_POST_NOTIF || requestCode == REQ_PERMS) {
            pushPermissionState()
        }
        if (requestCode == REQ_LOCATION && LocationStore.isEnabled(this)) {
            LocationTimelineService.start(this)
        }
        if (requestCode == REQ_LOCATION) {
            SleepSignals.register(this)
        }
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == REQ_HEALTH) {
            HealthConnectReader.refresh(this)
        }
        if (requestCode == REQ_FILE) {
            val uris = WebChromeClient.FileChooserParams.parseResult(resultCode, data)
            fileCallback?.onReceiveValue(uris)
            fileCallback = null
            return
        }
        if (requestCode != REQ_SPEECH || resultCode != RESULT_OK) return
        val spoken = data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull().orEmpty()
        if (spoken.isBlank() || !::web.isInitialized) return
        val encoded = org.json.JSONObject.quote(spoken)
        web.evaluateJavascript(
            "window.ShadowOnSpeechResult && window.ShadowOnSpeechResult($encoded);",
            null
        )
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
            ActivityCompat.requestPermissions(this, needed.toTypedArray(), REQ_PERMS)
        }
        maybeRequestExactAlarms()
    }

    private fun maybeRequestExactAlarms() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
        val alarm = getSystemService(AlarmManager::class.java)
        if (alarm.canScheduleExactAlarms()) return
        try {
            startActivity(
                Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM).apply {
                    data = Uri.parse("package:$packageName")
                }
            )
        } catch (_: Exception) {
        }
    }

    private fun notificationsGranted(): Boolean {
        val runtimeOk = if (Build.VERSION.SDK_INT >= 33) {
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        } else {
            true
        }
        return runtimeOk && NotificationManagerCompat.from(this).areNotificationsEnabled()
    }

    private fun askedNotifications(): Boolean {
        return getSharedPreferences(PREFS, MODE_PRIVATE).getBoolean(KEY_ASKED_NOTIF, false)
    }

    private fun markAskedNotifications() {
        getSharedPreferences(PREFS, MODE_PRIVATE).edit().putBoolean(KEY_ASKED_NOTIF, true).apply()
    }

    private fun openAppNotificationSettings() {
        try {
            startActivity(
                Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                    putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
                    putExtra("android.provider.extra.APP_PACKAGE", packageName)
                }
            )
        } catch (_: Exception) {
            try {
                startActivity(
                    Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                        data = Uri.parse("package:$packageName")
                    }
                )
            } catch (_: Exception) {
            }
        }
    }

    private fun requestNotificationPermissionInternal(): String {
        if (notificationsGranted()) return "granted"
        if (Build.VERSION.SDK_INT < 33) {
            if (!NotificationManagerCompat.from(this).areNotificationsEnabled()) {
                openAppNotificationSettings()
                return "settings"
            }
            return "granted"
        }
        val granted = ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        if (granted && !NotificationManagerCompat.from(this).areNotificationsEnabled()) {
            openAppNotificationSettings()
            return "settings"
        }
        val rationale = ActivityCompat.shouldShowRequestPermissionRationale(this, Manifest.permission.POST_NOTIFICATIONS)
        if (askedNotifications() && !rationale && !granted) {
            openAppNotificationSettings()
            return "settings"
        }
        markAskedNotifications()
        ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.POST_NOTIFICATIONS), REQ_POST_NOTIF)
        return "requested"
    }

    private fun pushPermissionState() {
        if (!::web.isInitialized) return
        val status = if (notificationsGranted()) "granted" else "denied"
        web.evaluateJavascript(
            "window.dispatchEvent(new CustomEvent('shadow:notif-perm',{detail:'$status'}));",
            null
        )
    }

    fun pushAutoTransactions() {
        if (!::web.isInitialized) return
        web.evaluateJavascript(
            "window.ShadowOnAutoTransactions && window.ShadowOnAutoTransactions();",
            null
        )
    }

    fun pushSmartAlerts() {
        if (!::web.isInitialized) return
        web.evaluateJavascript(
            "window.ShadowOnSmartAlerts && window.ShadowOnSmartAlerts();",
            null
        )
    }

    fun pushAutoTradeState() {
        if (!::web.isInitialized) return
        web.evaluateJavascript(
            "window.ShadowOnAutoTradeResume && window.ShadowOnAutoTradeResume();",
            null
        )
    }

    private fun maybeRequestIgnoreBatteryOptimizations() {
        try {
            val prefs = getSharedPreferences(PREFS, MODE_PRIVATE)
            if (prefs.getBoolean(KEY_ASKED_BATTERY, false)) return
            val pm = getSystemService(PowerManager::class.java)
            if (pm.isIgnoringBatteryOptimizations(packageName)) {
                prefs.edit().putBoolean(KEY_ASKED_BATTERY, true).apply()
                return
            }
            prefs.edit().putBoolean(KEY_ASKED_BATTERY, true).apply()
            startActivity(
                Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                    data = Uri.parse("package:$packageName")
                }
            )
            try {
                startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
            } catch (_: Exception) {
            }
        } catch (_: Exception) {
        }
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
        fun requestNotificationPermission(): String {
            val result = arrayOf("requested")
            val lock = Object()
            runOnUiThread {
                result[0] = requestNotificationPermissionInternal()
                synchronized(lock) { lock.notifyAll() }
            }
            synchronized(lock) {
                try {
                    lock.wait(1200)
                } catch (_: InterruptedException) {
                }
            }
            return if (notificationsGranted()) "granted" else result[0]
        }

        @JavascriptInterface
        fun hasNotificationPermission(): String {
            return if (notificationsGranted()) "true" else "false"
        }

        @JavascriptInterface
        fun sendTestNotification(title: String, body: String): String {
            runOnUiThread {
                if (!notificationsGranted()) {
                    requestNotificationPermissionInternal()
                }
                NotificationHub.showAlert(
                    this@MainActivity,
                    "shadow-test-${System.currentTimeMillis()}",
                    title.ifBlank { "SHADOW Test Alert" },
                    body.ifBlank { "This is a real SHADOW heads-up notification." }
                )
                vibratePhone(220)
            }
            return "sent"
        }

        @JavascriptInterface
        fun getAutoTransactions(): String {
            return UpiNotificationListener.dump(this@MainActivity)
        }

        @JavascriptInterface
        fun getSmartAlerts(): String {
            return SmartAlertStore.dumpAlerts(this@MainActivity)
        }

        @JavascriptInterface
        fun markSmartAlertHandled(id: String): String {
            return if (SmartAlertStore.markHandled(this@MainActivity, id)) "handled" else "missing"
        }

        @JavascriptInterface
        fun dismissSmartAlert(id: String): String {
            return if (SmartAlertStore.dismiss(this@MainActivity, id)) "dismissed" else "missing"
        }

        @JavascriptInterface
        fun syncSmartAlertConfig(jsonConfig: String): String {
            SmartAlertStore.applyConfig(this@MainActivity, jsonConfig)
            BillReminderScheduler.checkNow(this@MainActivity)
            return "synced"
        }

        @JavascriptInterface
        fun checkBillReminders(): String {
            return BillReminderScheduler.checkNow(this@MainActivity).toString()
        }

        @JavascriptInterface
        fun getDataUsageStats(): String {
            return UsageStatsHelper.snapshot(this@MainActivity).toString()
        }

        @JavascriptInterface
        fun getDataUsageStatsSince(cycleStartMs: String?): String {
            val start = cycleStartMs?.toLongOrNull()
            return UsageStatsHelper.snapshot(this@MainActivity, start).toString()
        }

        @JavascriptInterface
        fun getCalendarEvents(): String {
            return CalendarHelper.snapshot(this@MainActivity).toString()
        }

        @JavascriptInterface
        fun requestCalendarPermission(): String {
            if (CalendarHelper.hasPermission(this@MainActivity)) return "granted"
            runOnUiThread {
                ActivityCompat.requestPermissions(
                    this@MainActivity,
                    arrayOf(Manifest.permission.READ_CALENDAR),
                    REQ_CALENDAR
                )
            }
            return "requested"
        }

        @JavascriptInterface
        fun openUsageAccessSettings(): String {
            runOnUiThread {
                try {
                    startActivity(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS))
                } catch (_: Exception) {
                    Toast.makeText(this@MainActivity, "Could not open usage access settings.", Toast.LENGTH_SHORT).show()
                }
            }
            return "opened"
        }

        @JavascriptInterface
        fun openNotificationListenerSettings(): String {
            runOnUiThread {
                try {
                    startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
                } catch (_: Exception) {
                    Toast.makeText(this@MainActivity, "Could not open notification access.", Toast.LENGTH_SHORT).show()
                }
            }
            return "opened"
        }

        @JavascriptInterface
        fun hasNotificationListener(): String {
            return if (UpiNotificationListener.listenerEnabled(this@MainActivity)) "true" else "false"
        }

        @JavascriptInterface
        fun syncUpiAlerts(jsonConfig: String): String {
            UpiAlertStore.applyWebConfig(this@MainActivity, jsonConfig)
            PiTelegram.start(this@MainActivity)
            return "synced"
        }

        @JavascriptInterface
        fun showUpiDailySummary(): String {
            val totals = UpiSummaryScheduler.showNow(this@MainActivity, reason = "on-demand")
            return org.json.JSONObject()
                .put("day", totals.dayKey)
                .put("spent", totals.spent)
                .put("received", totals.received)
                .put("count", totals.count)
                .toString()
        }

        @JavascriptInterface
        fun getUpiDailySummary(): String {
            val totals = UpiSummaryScheduler.totalsForToday(this@MainActivity)
            return org.json.JSONObject()
                .put("day", totals.dayKey)
                .put("spent", totals.spent)
                .put("received", totals.received)
                .put("count", totals.count)
                .toString()
        }

        @JavascriptInterface
        fun openAppDetailsSettings(): String {
            runOnUiThread {
                try {
                    startActivity(
                        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                            data = Uri.parse("package:$packageName")
                        }
                    )
                } catch (_: Exception) {
                    Toast.makeText(this@MainActivity, "Could not open app settings.", Toast.LENGTH_SHORT).show()
                }
            }
            return "opened"
        }

        @JavascriptInterface
        fun getImportantInbox(): String {
            return ImportantInboxStore.dump(this@MainActivity)
        }

        @JavascriptInterface
        fun getJobTracker(): String {
            return JobTrackerStore.dump(this@MainActivity)
        }

        @JavascriptInterface
        fun saveJobTracker(raw: String): String {
            JobTrackerStore.save(this@MainActivity, raw)
            return "saved"
        }

        @JavascriptInterface
        fun getJobMeta(): String {
            return JobTrackerStore.dumpMeta(this@MainActivity)
        }

        @JavascriptInterface
        fun saveJobMeta(raw: String): String {
            JobTrackerStore.saveMeta(this@MainActivity, raw)
            return "saved"
        }

        @JavascriptInterface
        fun getImportantDigest(): String {
            return ImportantInboxStore.digest(this@MainActivity).toString()
        }

        @JavascriptInterface
        fun setDigestSchedule(enabled: String, hour: String): String {
            DigestScheduler.setSchedule(this@MainActivity, enabled == "true", hour.toIntOrNull() ?: 21)
            return "saved"
        }

        @JavascriptInterface
        fun scheduleTimedReminder(id: String, title: String, body: String, atMillis: String): String {
            val at = atMillis.toLongOrNull() ?: return "bad-time"
            ReminderScheduler.scheduleAt(this@MainActivity, id, title, body, at)
            return "scheduled"
        }

        @JavascriptInterface
        fun getTimedReminders(): String {
            return ReminderScheduler.dumpTimed(this@MainActivity)
        }

        @JavascriptInterface
        fun requestContactsPermission(): String {
            if (ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.READ_CONTACTS) == PackageManager.PERMISSION_GRANTED) {
                return "granted"
            }
            runOnUiThread {
                ActivityCompat.requestPermissions(this@MainActivity, arrayOf(Manifest.permission.READ_CONTACTS), REQ_CONTACTS)
            }
            return "requested"
        }

        @JavascriptInterface
        fun getContactBirthdays(): String {
            return ContactBirthdays.upcoming(this@MainActivity).toString()
        }

        @JavascriptInterface
        fun scheduleReminder(id: String, title: String, body: String, intervalMinutes: String): String {
            val minutes = intervalMinutes.toIntOrNull() ?: 15
            ReminderScheduler.schedule(
                this@MainActivity,
                id,
                title,
                body,
                minutes,
                frozen = false
            )
            return "scheduled"
        }

        @JavascriptInterface
        fun scheduleFrozenReminder(id: String, title: String, body: String, intervalMinutes: String): String {
            val minutes = intervalMinutes.toIntOrNull() ?: 15
            ReminderScheduler.schedule(
                this@MainActivity,
                id,
                title,
                body,
                minutes,
                frozen = true
            )
            return "scheduled"
        }

        @JavascriptInterface
        fun cancelReminder(id: String): String {
            ReminderScheduler.cancel(this@MainActivity, id)
            return "cancelled"
        }

        @JavascriptInterface
        fun showAlertNotification(id: String, title: String, body: String) {
            runOnUiThread {
                NotificationHub.showAlert(this@MainActivity, id, title, body)
                vibratePhone(180)
            }
        }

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
                "notifications" -> Settings.ACTION_APP_NOTIFICATION_SETTINGS
                "listener" -> Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS
                "main" -> Settings.ACTION_SETTINGS
                else -> return "Unknown settings section."
            }
            return try {
                val intent = Intent(action)
                if (section.equals("notifications", ignoreCase = true)) {
                    intent.putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
                }
                startActivity(intent)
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
                NotificationHub.showSticky(this@MainActivity, id, title, body)
                vibratePhone()
            }
        }

        @JavascriptInterface
        fun cancelStickyNotification(id: String) {
            runOnUiThread {
                NotificationHub.cancel(this@MainActivity, id)
            }
        }

        @JavascriptInterface
        fun vibrate(ms: String) {
            val duration = ms.toLongOrNull()?.coerceIn(20L, 1500L) ?: 80L
            runOnUiThread { vibratePhone(duration) }
        }

        @JavascriptInterface
        fun hapticPattern(kind: String): String {
            runOnUiThread {
                val timings = when (kind) {
                    "confirm" -> longArrayOf(0, 24, 36, 28)
                    "listen" -> longArrayOf(0, 30, 40, 18)
                    else -> longArrayOf(0, 16)
                }
                vibratePattern(timings)
            }
            return "ok"
        }

        @JavascriptInterface
        fun syncPresence(json: String): String {
            PresenceStore.save(this@MainActivity, json)
            ShadowWidgetProvider.refresh(this@MainActivity)
            return "saved"
        }

        @JavascriptInterface
        fun syncAutoTrade(jsonConfig: String): String {
            val result = AutoTradeController.syncFromWeb(this@MainActivity, jsonConfig)
            try {
                val auto = org.json.JSONObject(jsonConfig).optBoolean("auto", false)
                if (auto) {
                    runOnUiThread {
                        if (!notificationsGranted()) requestNotificationPermissionInternal()
                        maybeRequestIgnoreBatteryOptimizations()
                    }
                }
            } catch (_: Exception) {
            }
            return result
        }

        @JavascriptInterface
        fun stopAutoTrade(): String {
            AutoTradeController.stop(this@MainActivity, disableAuto = true)
            return AutoTradeStore.publicState(this@MainActivity).toString()
        }

        @JavascriptInterface
        fun getAutoTradeState(): String {
            return AutoTradeStore.publicState(this@MainActivity).toString()
        }

        @JavascriptInterface
        fun getDeviceSignals(): String {
            val battery = getSystemService(android.os.BatteryManager::class.java)
                ?.getIntProperty(android.os.BatteryManager.BATTERY_PROPERTY_CAPACITY) ?: -1
            val online = getSystemService(android.net.ConnectivityManager::class.java)?.activeNetwork != null
            return org.json.JSONObject()
                .put("battery", battery)
                .put("online", online)
                .toString()
        }

        @JavascriptInterface
        fun getBatteryStatus(): String {
            val pm = getSystemService(PowerManager::class.java)
            val ignoring = pm.isIgnoringBatteryOptimizations(packageName)
            return org.json.JSONObject()
                .put("unrestricted", ignoring)
                .put("label", if (ignoring) "Unrestricted" else "Optimized · background trading can be killed")
                .toString()
        }

        @JavascriptInterface
        fun requestUnrestrictedBattery(): String {
            runOnUiThread { maybeRequestIgnoreBatteryOptimizations() }
            return getBatteryStatus()
        }

        @JavascriptInterface
        fun syncExpenseLedger(jsonConfig: String): String {
            ExpenseStore.applyWebConfig(this@MainActivity, jsonConfig)
            return "synced"
        }

        @JavascriptInterface
        fun getLearnSnapshot(): String {
            return LearnSnapshotStore.read(this@MainActivity)
        }

        @JavascriptInterface
        fun startLocationTimeline(): String {
            val fine = ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.ACCESS_FINE_LOCATION)
            val coarse = ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.ACCESS_COARSE_LOCATION)
            if (fine != PackageManager.PERMISSION_GRANTED && coarse != PackageManager.PERMISSION_GRANTED) {
                runOnUiThread {
                    ActivityCompat.requestPermissions(
                        this@MainActivity,
                        arrayOf(
                            Manifest.permission.ACCESS_FINE_LOCATION,
                            Manifest.permission.ACCESS_COARSE_LOCATION
                        ),
                        REQ_LOCATION
                    )
                }
                LocationStore.setEnabled(this@MainActivity, true)
                return "permission"
            }
            LocationStore.setEnabled(this@MainActivity, true)
            LocationTimelineService.start(this@MainActivity)
            return "started"
        }

        @JavascriptInterface
        fun stopLocationTimeline(): String {
            LocationTimelineService.stop(this@MainActivity)
            return "stopped"
        }

        @JavascriptInterface
        fun getLocationTimeline(): String {
            return LocationStore.dump(this@MainActivity)
        }

        @JavascriptInterface
        fun getLifeSnapshot(): String = LifeSnapshot.build(this@MainActivity).toString()

        @JavascriptInterface
        fun setWakeAlarm(hour: String, minute: String, message: String): String {
            val intent = Intent(android.provider.AlarmClock.ACTION_SET_ALARM)
                .putExtra(android.provider.AlarmClock.EXTRA_HOUR, hour.toIntOrNull() ?: return "bad-hour")
                .putExtra(android.provider.AlarmClock.EXTRA_MINUTES, minute.toIntOrNull() ?: 0)
                .putExtra(android.provider.AlarmClock.EXTRA_MESSAGE, message.ifBlank { "SHADOW wake" })
            return try {
                startActivity(intent)
                "armed"
            } catch (_: Exception) {
                "missing-clock"
            }
        }

        @JavascriptInterface
        fun openWellbeing(): String {
            val launch = packageManager.getLaunchIntentForPackage("com.google.android.apps.wellbeing")
            return try {
                if (launch != null) startActivity(launch)
                else startActivity(Intent(Settings.ACTION_SETTINGS))
                "opened"
            } catch (_: Exception) {
                "missing"
            }
        }

        @JavascriptInterface
        fun sharePng(dataUrl: String, name: String): String {
            return try {
                val raw = dataUrl.substringAfter("base64,", "")
                if (raw.isBlank()) return "empty"
                val bytes = android.util.Base64.decode(raw, android.util.Base64.DEFAULT)
                val dir = java.io.File(cacheDir, "share").apply { mkdirs() }
                val file = java.io.File(dir, name.ifBlank { "shadow-story.png" })
                file.writeBytes(bytes)
                val uri = androidx.core.content.FileProvider.getUriForFile(this@MainActivity, "$packageName.fileprovider", file)
                val send = Intent(Intent.ACTION_SEND).setType("image/png").putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                startActivity(Intent.createChooser(send, "Share story"))
                "shared"
            } catch (_: Exception) {
                "failed"
            }
        }

        @JavascriptInterface
        fun setPlaceFence(id: String, lat: String, lon: String, transition: String, title: String): String {
            return PlaceFence.set(this@MainActivity, id, lat.toDoubleOrNull() ?: return "bad-place", lon.toDoubleOrNull() ?: return "bad-place", transition, title)
        }

        @JavascriptInterface
        fun clearPlaceFence(id: String): String = PlaceFence.clear(this@MainActivity, id)

        @JavascriptInterface
        fun telegramStatus(): String = PiTelegramStore.status(this@MainActivity).toString()

        @JavascriptInterface
        fun telegramToggle(key: String, on: String): String {
            PiTelegramStore.setToggle(this@MainActivity, key, on == "true")
            PiTelegram.start(this@MainActivity)
            return PiTelegramStore.status(this@MainActivity).toString()
        }

        @JavascriptInterface
        fun enableAutoMode(): String {
            val app = this@MainActivity
            LifeStore.prefs(app).edit()
                .putBoolean("auto_mode", true)
                .putBoolean("brief_morning", true)
                .putBoolean("brief_evening", true)
                .putBoolean("brief_weekly", true)
                .putBoolean("brief_nudge", true)
                .apply()
            LifeStore.setSource(app, "location", true)
            LifeStore.setSource(app, "usage", true)
            LifeStore.setSource(app, "sleep", true)
            LifeStore.setSource(app, "mood", true)
            val fine = ContextCompat.checkSelfPermission(app, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
            if (fine) {
                LocationStore.setEnabled(app, true)
                LocationTimelineService.start(app)
            }
            LifeMonitor.start(app)
            if (Build.VERSION.SDK_INT >= 29 &&
                ContextCompat.checkSelfPermission(app, Manifest.permission.ACTIVITY_RECOGNITION) != PackageManager.PERMISSION_GRANTED
            ) {
                ActivityCompat.requestPermissions(app, arrayOf(Manifest.permission.ACTIVITY_RECOGNITION), REQ_LOCATION)
            }
            SleepSignals.register(app)
            HealthConnectReader.refresh(app)
            ShadowWorkScheduler.scheduleAll(app)
            PiDelivery.tick(app)
            return LifeSnapshot.sources(app).put("auto", true).toString()
        }

        @JavascriptInterface
        fun setAutoToggle(key: String, on: String): String {
            LifeStore.prefs(this@MainActivity).edit().putBoolean(key, on == "true" || on == "1").apply()
            return "saved"
        }

        @JavascriptInterface
        fun getPermissionChecklist(): String {
            val fine = ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
            val background = if (Build.VERSION.SDK_INT >= 29) {
                ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.ACCESS_BACKGROUND_LOCATION) == PackageManager.PERMISSION_GRANTED
            } else fine
            val activity = if (Build.VERSION.SDK_INT >= 29) {
                ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.ACTIVITY_RECOGNITION) == PackageManager.PERMISSION_GRANTED
            } else true
            val contacts = ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.READ_CONTACTS) == PackageManager.PERMISSION_GRANTED
            val battery = getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(packageName)
            return org.json.JSONObject()
                .put("usage", UsageStatsHelper.hasPermission(this@MainActivity))
                .put("location", fine && background)
                .put("locationForeground", fine)
                .put("notifications", UpiNotificationListener.listenerEnabled(this@MainActivity))
                .put("battery", battery)
                .put("activity", activity)
                .put("contacts", contacts)
                .put("health", HealthConnectReader.status(this@MainActivity) == "granted")
                .put("healthAvailable", HealthConnectReader.available(this@MainActivity))
                .toString()
        }

        @JavascriptInterface
        fun requestLifePermission(kind: String): String {
            runOnUiThread {
                when (kind) {
                    "usage" -> openUsageAccessSettings()
                    "notifications" -> openNotificationListenerSettings()
                    "battery" -> requestUnrestrictedBattery()
                    "contacts" -> requestContactsPermission()
                    "activity" -> if (Build.VERSION.SDK_INT >= 29) {
                        ActivityCompat.requestPermissions(this@MainActivity, arrayOf(Manifest.permission.ACTIVITY_RECOGNITION), REQ_LOCATION)
                    }
                    "health" -> {
                        try {
                            val intent = androidx.health.connect.client.PermissionController
                                .createRequestPermissionResultContract()
                                .createIntent(this@MainActivity, HealthConnectReader.permissions)
                            startActivityForResult(intent, REQ_HEALTH)
                        } catch (_: Exception) {
                            val launch = packageManager.getLaunchIntentForPackage("com.google.android.apps.healthdata")
                            if (launch != null) startActivity(launch)
                        }
                    }
                    "location" -> {
                        val fine = ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
                        if (!fine) {
                            ActivityCompat.requestPermissions(
                                this@MainActivity,
                                arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION),
                                REQ_LOCATION
                            )
                        } else if (Build.VERSION.SDK_INT >= 29) {
                            ActivityCompat.requestPermissions(this@MainActivity, arrayOf(Manifest.permission.ACCESS_BACKGROUND_LOCATION), REQ_LOCATION)
                        }
                    }
                }
            }
            return "asked"
        }

        @JavascriptInterface
        fun setLifeSource(source: String, on: String): String {
            LifeStore.setSource(this@MainActivity, source, on == "true" || on == "1")
            return "saved"
        }

        @JavascriptInterface
        fun saveWhatsAppConfig(json: String): String {
            WhatsAppReplyHandler.saveConfig(this@MainActivity, org.json.JSONObject(json))
            return "saved"
        }

        @JavascriptInterface
        fun syncAiForReplies(provider: String, key: String, model: String): String {
            LifeStore.prefs(this@MainActivity).edit()
                .putString("ai_provider", provider)
                .putString("ai_key", key)
                .putString("ai_model", model)
                .apply()
            return "saved"
        }

        @JavascriptInterface
        fun correctSleep(day: String, sleepAt: String, wakeAt: String): String {
            LifeStore.correctSleep(this@MainActivity, day, sleepAt.toLong(), wakeAt.toLong())
            return "saved"
        }

        @JavascriptInterface
        fun saveMoodCheckIn(score: String): String {
            LifeStore.checkIn(this@MainActivity, IstCalendar.dayKey(), score.toIntOrNull() ?: 3)
            return "saved"
        }

        @JavascriptInterface
        fun exportLifeData(): String = LifeStore.exportJson(this@MainActivity)

        @JavascriptInterface
        fun deleteLifeData(): String {
            LifeStore.deleteAll(this@MainActivity)
            return "deleted"
        }

        @JavascriptInterface
        fun setPiAlertPref(key: String, on: String): String {
            LifeStore.prefs(this@MainActivity).edit().putBoolean(key, on == "true" || on == "1").apply()
            return "saved"
        }

        @JavascriptInterface
        fun setEveningReport(on: String): String {
            LifeStore.prefs(this@MainActivity).edit().putBoolean("evening_report", on == "true" || on == "1").apply()
            return "saved"
        }

        @JavascriptInterface
        fun consumeSharedText(): String {
            return LocationStore.consumeShare(this@MainActivity)
        }

        @JavascriptInterface
        fun checkForUpdate(): String {
            return try {
                UpdateChecker.toJson(UpdateChecker.check())
            } catch (err: Exception) {
                org.json.JSONObject()
                    .put("ok", false)
                    .put("updateAvailable", false)
                    .put("error", err.message ?: "Update check failed")
                    .toString()
            }
        }

        @JavascriptInterface
        fun downloadAndInstallUpdate(): String {
            return try {
                val info = UpdateChecker.check()
                if (!info.updateAvailable) return "current"
                AppUpdater.start(this@MainActivity, info.apkUrl)
            } catch (err: Exception) {
                err.message ?: "Update failed"
            }
        }

        @JavascriptInterface
        fun getUpdateState(): String = AppUpdater.stateJson()

        @JavascriptInterface
        fun listenSpeak(text: String, rate: String, voice: String): String {
            val intent = Intent(this@MainActivity, ListenPlaybackService::class.java).apply {
                action = ListenPlaybackService.ACTION_SPEAK
                putExtra(ListenPlaybackService.EXTRA_TEXT, text.take(3500))
                putExtra(ListenPlaybackService.EXTRA_RATE, rate)
                putExtra(ListenPlaybackService.EXTRA_VOICE, voice)
                putExtra(ListenPlaybackService.EXTRA_TITLE, "SHADOW Listen")
            }
            if (Build.VERSION.SDK_INT >= 26) startForegroundService(intent) else startService(intent)
            return "speaking"
        }

        @JavascriptInterface
        fun listenStop(): String {
            stopService(Intent(this@MainActivity, ListenPlaybackService::class.java))
            NotificationManagerCompat.from(this@MainActivity).cancel(ListenPlaybackService.NOTIFY_ID)
            return "stopped"
        }

        @JavascriptInterface
        fun listenSetRate(rate: String): String {
            startService(
                Intent(this@MainActivity, ListenPlaybackService::class.java)
                    .setAction(ListenPlaybackService.ACTION_RATE)
                    .putExtra(ListenPlaybackService.EXTRA_RATE, rate)
            )
            return "rate"
        }

        @JavascriptInterface
        fun listenVoices(): String {
            return ListenPlaybackService.instance?.voicesJson() ?: "[]"
        }

        @JavascriptInterface
        fun startSpeechRecognition(): String {
            runOnUiThread {
                try {
                    val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                        putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                        putExtra(RecognizerIntent.EXTRA_PROMPT, "Speak a product, dish, or topic")
                    }
                    startActivityForResult(intent, REQ_SPEECH)
                } catch (_: Exception) {
                    Toast.makeText(this@MainActivity, "Speech recognition is unavailable.", Toast.LENGTH_SHORT).show()
                }
            }
            return "listening"
        }
    }

    private fun vibratePattern(timings: LongArray) {
        try {
            if (Build.VERSION.SDK_INT >= 31) {
                val manager = getSystemService(VibratorManager::class.java)
                manager.defaultVibrator.vibrate(VibrationEffect.createWaveform(timings, -1))
            } else {
                @Suppress("DEPRECATION")
                val vibrator = getSystemService(VIBRATOR_SERVICE) as Vibrator
                if (Build.VERSION.SDK_INT >= 26) {
                    vibrator.vibrate(VibrationEffect.createWaveform(timings, -1))
                } else {
                    @Suppress("DEPRECATION")
                    vibrator.vibrate(timings, -1)
                }
            }
        } catch (_: Exception) {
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
        private const val REQ_PERMS = 42
        private const val REQ_POST_NOTIF = 43
        private const val REQ_LOCATION = 44
        private const val REQ_HEALTH = 45
        private const val REQ_SPEECH = 45
        private const val REQ_FILE = 46
        private const val REQ_CALENDAR = 47
        private const val REQ_CONTACTS = 48
        private const val PREFS = "shadow_device_v7"
        private const val KEY_ASKED_NOTIF = "asked_post_notifications"
        private const val KEY_ASKED_BATTERY = "asked_ignore_battery_optimizations"

        @Volatile
        private var instance: MainActivity? = null

        fun notifyAutoTransactions() {
            val activity = instance ?: return
            activity.runOnUiThread { activity.pushAutoTransactions() }
        }

        fun notifySmartAlerts() {
            val activity = instance ?: return
            activity.runOnUiThread { activity.pushSmartAlerts() }
        }

        fun notifyAutoTradeState() {
            val activity = instance ?: return
            activity.runOnUiThread { activity.pushAutoTradeState() }
        }

        fun notifyTimeline() {
            val activity = instance ?: return
            activity.runOnUiThread { activity.pushTimeline() }
        }

        fun notifyListen(kind: String) {
            val activity = instance ?: return
            activity.runOnUiThread {
                val js = when (kind) {
                    "end" -> "window.ShadowListen && window.ShadowListen.onNativeEnd()"
                    "start" -> "window.ShadowListen && window.ShadowListen.onNativeStart()"
                    "error" -> "window.ShadowListen && window.ShadowListen.onNativeError()"
                    else -> "window.ShadowListen && window.ShadowListen.onNativeRange()"
                }
                activity.web.evaluateJavascript(js, null)
            }
        }
    }
}
