package ai.shadow.companion

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class UpdateCheckerTest {
    @Test
    fun comparesSemanticVersions() {
        assertTrue(UpdateChecker.compareVersions("7.3.0", "7.2.0") > 0)
        assertTrue(UpdateChecker.compareVersions("7.3.1", "7.3.0") > 0)
        assertEquals(0, UpdateChecker.compareVersions("v7.3.0", "7.3.0"))
        assertTrue(UpdateChecker.compareVersions("7.2.9", "7.3.0") < 0)
    }

    @Test
    fun sameVersionKeepsGithubApkUrlWhenVersionJsonHasHigherCode() {
        val release = JSONObject()
            .put("version", "7.3.0")
            .put("versionCode", 0)
            .put("notes", "GitHub release notes")
            .put("apkUrl", "https://github.com/ymparmar/SHADOW/releases/latest/download/SHADOW-app-debug.apk")
            .put("source", "github-releases")
        val pages = JSONObject()
            .put("version", "7.3.0")
            .put("versionCode", 73)
            .put("notes", "")
            .put("apkUrl", "")
            .put("source", "https://ymparmar.github.io/SHADOW/version.json")
        val best = UpdateChecker.pickBest(listOf(pages, release))
        assertEquals("7.3.0", best?.optString("version"))
        assertEquals(73, best?.optInt("versionCode"))
        assertEquals(
            "https://github.com/ymparmar/SHADOW/releases/latest/download/SHADOW-app-debug.apk",
            best?.optString("apkUrl")
        )
        assertEquals("GitHub release notes", best?.optString("notes"))
        assertEquals("github-releases", best?.optString("source"))
    }
}
