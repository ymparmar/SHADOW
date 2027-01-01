package ai.shadow.companion

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

object LifeSnapshot {
    fun build(context: Context): JSONObject {
        val day = IstCalendar.dayKey()
        val usage = if (LifeStore.sourceOn(context, "usage")) AppUsageCollector.snapshot(context) else JSONObject().put("hasPermission", UsageStatsHelper.hasPermission(context))
        val since = System.currentTimeMillis() - 8L * 24L * 60L * 60L * 1000L
        val nights = if (LifeStore.sourceOn(context, "sleep")) {
            SleepEngine.infer(LifeStore.events(context, since), LifeStore.corrections(context))
        } else emptyList()
        val last = nights.lastOrNull()
        val week = SleepEngine.weekly(nights)
        val visits = if (LifeStore.sourceOn(context, "location")) LifeStore.visits(context, day) else JSONArray()
        val mood = MoodEngine.score(
            MoodInput(
                sleepMin = last?.durationMin ?: 0,
                screenMin = usage.optInt("todayMin"),
                socialShare = usage.optDouble("socialShare", 0.0),
                lateNightMin = usage.optInt("lateNightMin"),
                places = visits.length(),
                notificationLoad = 0,
                checkIn = LifeStore.checkInScore(context, day)
            )
        )
        val patterns = MoodEngine.patterns(
            weekendSleepHour = null,
            weekdaySleepHour = null,
            socialPeakHour = usage.optInt("peakSocialHour", -1).takeIf { it >= 0 },
            socialApp = usage.optString("peakSocialApp")
        )
        val sleepRows = JSONArray()
        nights.takeLast(7).forEach { night ->
            sleepRows.put(
                JSONObject()
                    .put("day", night.day)
                    .put("sleepAt", night.sleepAt)
                    .put("wakeAt", night.wakeAt)
                    .put("sleepIst", IstCalendar.formatIst(night.sleepAt))
                    .put("wakeIst", IstCalendar.formatIst(night.wakeAt))
                    .put("durationMin", night.durationMin)
                    .put("estimated", night.estimated)
                    .put("corrected", night.corrected)
            )
        }
        return JSONObject()
            .put("day", day)
            .put("visits", visits)
            .put("usage", usage)
            .put("sleep", sleepRows)
            .put("sleepWeek", JSONObject(week))
            .put(
                "mood",
                JSONObject()
                    .put("score", mood.score)
                    .put("label", mood.label)
                    .put("why", JSONArray(mood.why))
                    .put("medical", false)
            )
            .put("patterns", JSONArray(patterns))
            .put("replies", LifeStore.replyLog(context))
            .put("sources", sources(context))
            .put("whatsapp", WhatsAppReplyHandler.configJson(context))
    }

    fun sources(context: Context): JSONObject = JSONObject()
        .put("location", LifeStore.sourceOn(context, "location"))
        .put("usage", LifeStore.sourceOn(context, "usage"))
        .put("sleep", LifeStore.sourceOn(context, "sleep"))
        .put("mood", LifeStore.sourceOn(context, "mood"))
        .put("whatsapp", LifeStore.sourceOn(context, "whatsapp"))
}
