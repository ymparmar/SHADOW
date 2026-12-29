package ai.shadow.companion

import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

object UpdateChecker {
    const val LOCAL_VERSION = "7.9.0"
    const val LOCAL_CODE = 79
    private const val RELEASE_API = "https://api.github.com/repos/ymparmar/SHADOW/releases/latest"
    private const val PAGES_VERSION = "https://ymparmar.github.io/SHADOW/version.json"
    private const val BACKEND_VERSION = "https://shadow-v2-kohl.vercel.app/api/app/version"

    data class UpdateInfo(
        val updateAvailable: Boolean,
        val localVersion: String,
        val latestVersion: String,
        val latestCode: Int,
        val notes: String,
        val apkUrl: String,
        val source: String
    )

    fun check(): UpdateInfo {
        val candidates = mutableListOf<JSONObject>()
        fetchJson(RELEASE_API)?.let { release ->
            val version = release.optString("tag_name").ifBlank { release.optString("name") }.removePrefix("v")
            val apk = apkFromRelease(release)
            if (version.isNotBlank()) {
                candidates.add(
                    JSONObject()
                        .put("version", version)
                        .put("versionCode", 0)
                        .put("notes", release.optString("body"))
                        .put("apkUrl", apk)
                        .put("source", "github-releases")
                )
            }
        }
        for (url in listOf(PAGES_VERSION, BACKEND_VERSION)) {
            fetchJson(url)?.let { json ->
                if (json.optString("version").isNotBlank()) {
                    json.put("source", url)
                    candidates.add(json)
                }
            }
        }
        val best = pickBest(candidates)
        val latestVersion = best?.optString("version") ?: LOCAL_VERSION
        val latestCode = best?.optInt("versionCode") ?: LOCAL_CODE
        val newer = compareVersions(latestVersion, LOCAL_VERSION) > 0 || latestCode > LOCAL_CODE
        return UpdateInfo(
            updateAvailable = newer,
            localVersion = LOCAL_VERSION,
            latestVersion = latestVersion,
            latestCode = latestCode,
            notes = best?.optString("notes").orEmpty(),
            apkUrl = best?.optString("apkUrl").orEmpty(),
            source = best?.optString("source") ?: "local"
        )
    }

    fun pickBest(candidates: List<JSONObject>): JSONObject? {
        if (candidates.isEmpty()) return null
        val ranked = candidates.sortedWith { a, b ->
            val versionCmp = compareVersions(b.optString("version"), a.optString("version"))
            if (versionCmp != 0) versionCmp else b.optInt("versionCode").compareTo(a.optInt("versionCode"))
        }
        val topVersion = ranked.first().optString("version")
        val tied = ranked.filter { compareVersions(it.optString("version"), topVersion) == 0 }
        val merged = JSONObject(tied.first().toString())
        var bestCode = 0
        var apkUrl = ""
        var notes = ""
        var source = tied.first().optString("source")
        for (row in tied) {
            bestCode = maxOf(bestCode, row.optInt("versionCode"))
            val rowApk = row.optString("apkUrl")
            val rowNotes = row.optString("notes")
            val rowSource = row.optString("source")
            if (rowApk.isNotBlank() && (apkUrl.isBlank() || rowSource == "github-releases")) {
                apkUrl = rowApk
                source = rowSource.ifBlank { source }
            }
            if (rowNotes.isNotBlank() && (notes.isBlank() || rowSource == "github-releases")) {
                notes = rowNotes
            }
        }
        merged.put("version", topVersion)
        merged.put("versionCode", bestCode)
        merged.put("apkUrl", apkUrl)
        merged.put("notes", notes)
        merged.put("source", source)
        return merged
    }

    fun toJson(info: UpdateInfo): String {
        return JSONObject()
            .put("ok", true)
            .put("updateAvailable", info.updateAvailable)
            .put("localVersion", info.localVersion)
            .put("latestVersion", info.latestVersion)
            .put("latestCode", info.latestCode)
            .put("notes", info.notes)
            .put("apkUrl", info.apkUrl)
            .put("source", info.source)
            .toString()
    }

    fun compareVersions(remote: String, local: String): Int {
        val a = remote.removePrefix("v").split(".").map { it.toIntOrNull() ?: 0 }
        val b = local.removePrefix("v").split(".").map { it.toIntOrNull() ?: 0 }
        val len = maxOf(a.size, b.size)
        for (i in 0 until len) {
            val left = a.getOrElse(i) { 0 }
            val right = b.getOrElse(i) { 0 }
            if (left != right) return left.compareTo(right)
        }
        return 0
    }

    private fun apkFromRelease(release: JSONObject): String {
        val assets = release.optJSONArray("assets") ?: JSONArray()
        var fallback = ""
        for (i in 0 until assets.length()) {
            val asset = assets.optJSONObject(i) ?: continue
            val name = asset.optString("name")
            val url = asset.optString("browser_download_url")
            if (!name.endsWith(".apk", ignoreCase = true) || !url.startsWith("https://")) continue
            if (name.equals("SHADOW-app-debug.apk", ignoreCase = true)) return url
            if (fallback.isBlank()) fallback = url
        }
        return fallback
    }

    private fun fetchJson(url: String): JSONObject? {
        return try {
            val conn = (URL(url).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 12_000
                readTimeout = 15_000
                setRequestProperty("Accept", "application/json")
                setRequestProperty("User-Agent", "SHADOW-Updater/7.3")
            }
            val code = conn.responseCode
            val text = (if (code in 200..299) conn.inputStream else conn.errorStream)
                ?.bufferedReader()?.use { it.readText() }.orEmpty()
            conn.disconnect()
            if (code !in 200..299 || text.isBlank()) null else JSONObject(text)
        } catch (_: Exception) {
            null
        }
    }
}
