package ai.shadow.companion

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

object AppUpdater {
    private val executor = Executors.newSingleThreadExecutor()
    private val busy = AtomicBoolean(false)

    @Volatile
    private var status: String = "idle"

    @Volatile
    private var progress: Int = 0

    @Volatile
    private var error: String = ""

    @Volatile
    private var apkUrl: String = ""

    fun stateJson(): String {
        return JSONObject()
            .put("status", status)
            .put("progress", progress)
            .put("error", error)
            .put("apkUrl", apkUrl)
            .toString()
    }

    fun start(activity: Activity, url: String): String {
        if (url.isBlank() || !url.startsWith("https://")) {
            status = "error"
            error = "No APK URL is published for this update yet."
            return "missing-apk"
        }
        if (Build.VERSION.SDK_INT >= 26 && !activity.packageManager.canRequestPackageInstalls()) {
            status = "permission"
            error = "Allow SHADOW to install updates."
            activity.startActivity(
                Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:${activity.packageName}")
                ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            )
            return "permission"
        }
        if (!busy.compareAndSet(false, true)) return "busy"
        apkUrl = url
        status = "downloading"
        progress = 0
        error = ""
        executor.execute {
            try {
                val file = download(activity, url)
                status = "installing"
                progress = 100
                activity.runOnUiThread { install(activity, file) }
            } catch (err: Exception) {
                status = "error"
                error = err.message ?: "APK download failed."
            } finally {
                busy.set(false)
            }
        }
        return "started"
    }

    private fun download(activity: Activity, url: String): File {
        val dir = File(activity.cacheDir, "updates").apply { mkdirs() }
        val out = File(dir, "SHADOW-update.apk")
        if (out.exists()) out.delete()
        val conn = (URL(url).openConnection() as HttpURLConnection).apply {
            instanceFollowRedirects = true
            connectTimeout = 20_000
            readTimeout = 30_000
            setRequestProperty("User-Agent", "SHADOW-Updater/7.3")
            setRequestProperty("Accept", "application/vnd.android.package-archive,application/octet-stream,*/*")
        }
        val code = conn.responseCode
        if (code !in 200..299) {
            conn.disconnect()
            throw IllegalStateException("APK download HTTP $code")
        }
        val total = conn.contentLength
        conn.inputStream.use { input ->
            out.outputStream().use { output ->
                val buf = ByteArray(16 * 1024)
                var read: Int
                var copied = 0L
                while (input.read(buf).also { read = it } >= 0) {
                    output.write(buf, 0, read)
                    copied += read
                    if (total > 0) progress = ((copied * 100) / total).toInt().coerceIn(0, 99)
                }
            }
        }
        conn.disconnect()
        if (out.length() < 1024) throw IllegalStateException("Downloaded APK is empty.")
        return out
    }

    private fun install(activity: Activity, file: File) {
        val uri = FileProvider.getUriForFile(activity, "${activity.packageName}.fileprovider", file)
        val intent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        activity.startActivity(intent)
    }
}
