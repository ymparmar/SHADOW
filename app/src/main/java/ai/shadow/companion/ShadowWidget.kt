package ai.shadow.companion

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import org.json.JSONObject

object PresenceStore {
    private const val PREFS = "shadow_presence_v82"

    fun save(context: Context, json: String) {
        context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().putString("presence", json).apply()
    }

    fun line(context: Context): String {
        val raw = context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString("presence", "") ?: ""
        return try {
            val json = JSONObject(raw)
            json.optString("line").ifBlank { json.optString("greeting") }
        } catch (_: Exception) {
            ""
        }
    }
}

class ShadowWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        for (id in ids) manager.updateAppWidget(id, views(context))
    }

    companion object {
        fun refresh(context: Context) {
            val manager = AppWidgetManager.getInstance(context)
            val ids = manager.getAppWidgetIds(ComponentName(context, ShadowWidgetProvider::class.java))
            if (ids.isEmpty()) return
            for (id in ids) manager.updateAppWidget(id, views(context))
        }

        private fun views(context: Context): RemoteViews {
            val views = RemoteViews(context.packageName, R.layout.shadow_widget)
            val snap = runCatching { LifeSnapshot.build(context) }.getOrNull()
            val sleep = snap?.optJSONObject("auto")?.optJSONObject("sleep")
            val diary = snap?.optJSONObject("auto")?.optString("diary")
            val line = when {
                sleep != null -> "Sleep ${sleep.optInt("durationMin") / 60}h ${sleep.optInt("durationMin") % 60}m · ${sleep.optInt("confidence")}%"
                !diary.isNullOrBlank() && !diary.startsWith("Collecting") -> diary
                else -> PresenceStore.line(context).ifBlank { "Collecting phone signals for P.I." }
            }
            views.setTextViewText(R.id.widgetLine, line)
            val launch = Intent(context, MainActivity::class.java)
            val pending = PendingIntent.getActivity(
                context,
                0,
                launch,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            views.setOnClickPendingIntent(R.id.widgetRoot, pending)
            return views
        }
    }
}
