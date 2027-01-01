package ai.shadow.companion

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

object LifeSnapshot {
    fun build(context: Context): JSONObject {
        val day = IstCalendar.dayKey()
        val usage = if (LifeStore.sourceOn(context, "usage")) AppUsageCollector.snapshot(context) else JSONObject().put("hasPermission", UsageStatsHelper.hasPermission(context))
        val since = System.currentTimeMillis() - 8L * 24L * 60L * 60L * 1000L
        val events = LifeStore.events(context, since)
        val charging = events.any { it.kind == "charge_on" }
        val corrections = LifeStore.corrections(context)
        val heuristicNights = if (LifeStore.sourceOn(context, "sleep")) {
            SleepEngine.infer(events, corrections).map { night ->
                if (night.corrected) night
                else AutoInfer.sleepFromSignals(events, SleepSignals.stillDuringNight(context), charging)
                    .firstOrNull { it.day == night.day }
                    ?: night
            }
        } else emptyList()
        val latestHeuristic = heuristicNights.lastOrNull()
        val correctedLast = latestHeuristic?.takeIf { it.corrected }
        val health = HealthConnectReader.cachedSleep(context)?.takeIf { night ->
            night.wakeAt >= System.currentTimeMillis() - 36L * 3600_000L && night.day != correctedLast?.day
        }
        val api = SleepSignals.cachedApiSleep(context)?.takeIf { night ->
            night.wakeAt >= System.currentTimeMillis() - 36L * 3600_000L && night.day != correctedLast?.day
        }
        val chosen = AutoInfer.chooseSleep(
            corrected = correctedLast,
            health = health,
            api = api,
            heuristic = latestHeuristic
        )
        val nights = if (chosen == null) heuristicNights else {
            (heuristicNights.filter { it.day != chosen.day } + chosen).sortedBy { it.day }
        }
        val last = nights.lastOrNull()
        val week = SleepEngine.weekly(nights)
        val visits = if (LifeStore.sourceOn(context, "location")) LifeStore.visits(context, day) else JSONArray()
        val passive = PassiveCollector.snapshot(context)
        val steps = if (passive.isNull("steps")) null else passive.optInt("steps")
        val mood = AutoInfer.mood(
            sleepMin = last?.durationMin,
            screenMin = usage.optInt("todayMin").takeIf { usage.optBoolean("hasPermission") },
            socialShare = usage.optDouble("socialShare").takeIf { usage.optBoolean("hasPermission") },
            lateNightMin = usage.optInt("lateNightMin").takeIf { usage.optBoolean("hasPermission") },
            places = visits.length().takeIf { visits.length() > 0 },
            steps = steps,
            sleepSource = last?.source,
            bedtimeSpreadMin = AutoInfer.bedtimeSpreadMin(nights),
            notificationLoad = notificationTotal(passive),
            loggedMood = LifeStore.checkInScore(context, day)
        )
        val sleepRows = JSONArray()
        nights.takeLast(7).forEach { night ->
            sleepRows.put(nightJson(night))
        }
        return JSONObject()
            .put("day", day)
            .put("visits", visits)
            .put("visitWeek", LifeStore.visits(context))
            .put("usage", usage)
            .put("usageHistory", LifeStore.usageHistory(context))
            .put("stepHistory", stepHistory(context))
            .put("sleep", sleepRows)
            .put("sleepWeek", JSONObject(week))
            .put(
                "mood",
                JSONObject()
                    .put("score", mood.score)
                    .put("label", mood.label)
                    .put("confidence", mood.confidence)
                    .put("why", JSONArray(mood.why))
                    .put("source", mood.source)
                    .put("medical", false)
            )
            .put("patterns", JSONArray(MoodEngine.patterns(
                weekendSleepHour = null,
                weekdaySleepHour = null,
                socialPeakHour = usage.optInt("peakSocialHour", -1).takeIf { it >= 0 },
                socialApp = usage.optString("peakSocialApp")
            )))
            .put("replies", LifeStore.replyLog(context))
            .put("sources", sources(context))
            .put("whatsapp", WhatsAppReplyHandler.configJson(context))
            .put("auto", auto(context, usage, visits, last, nights, steps))
            .put("passive", passive)
    }

    private fun auto(
        context: Context,
        usage: JSONObject,
        visits: JSONArray,
        last: SleepNight?,
        nights: List<SleepNight>,
        steps: Int?
    ): JSONObject {
        val placeVisits = mutableListOf<PlaceVisit>()
        val all = LifeStore.visits(context)
        for (i in 0 until all.length()) {
            val row = all.optJSONObject(i) ?: continue
            placeVisits += PlaceVisit(row.optDouble("lat"), row.optDouble("lon"), row.optLong("arrivedAt"), row.optInt("durationMin"), row.optString("place"))
        }
        val clusters = PlaceClusterer.cluster(placeVisits)
        val apps = mutableListOf<Pair<String, Int>>()
        val appRows = usage.optJSONArray("apps") ?: JSONArray()
        for (i in 0 until appRows.length()) {
            val row = appRows.optJSONObject(i) ?: continue
            apps += row.optString("label") to row.optInt("minutes")
        }
        val socialMin = (0 until appRows.length()).sumOf { index ->
            val row = appRows.optJSONObject(index)
            if (row?.optBoolean("social") == true) row.optInt("minutes") else 0
        }
        val mood = AutoInfer.mood(
            sleepMin = last?.durationMin,
            screenMin = usage.optInt("todayMin").takeIf { usage.optBoolean("hasPermission") },
            socialShare = usage.optDouble("socialShare").takeIf { usage.optBoolean("hasPermission") },
            lateNightMin = usage.optInt("lateNightMin").takeIf { usage.optBoolean("hasPermission") },
            places = visits.length().takeIf { visits.length() > 0 },
            steps = steps,
            sleepSource = last?.source,
            bedtimeSpreadMin = AutoInfer.bedtimeSpreadMin(nights),
            notificationLoad = null,
            loggedMood = LifeStore.checkInScore(context, IstCalendar.dayKey())
        )
        val places = (0 until visits.length()).mapNotNull { visits.optJSONObject(it)?.optString("label")?.ifBlank { visits.optJSONObject(it)?.optString("place") } }
        val habits = AutoInfer.habits(clusters, apps)
        val stepMedian = LifeStore.prefs(context).getInt("step_median", 0).takeIf { it > 0 }
        if (steps != null) rememberSteps(context, steps)
        val suggestions = AutoInfer.suggestions(
            sleepMin = last?.durationMin,
            lateNightMin = usage.optInt("lateNightMin").takeIf { usage.optBoolean("hasPermission") },
            socialMin = socialMin.takeIf { usage.optBoolean("hasPermission") },
            topSocialApp = usage.optString("peakSocialApp"),
            steps = steps,
            stepMedian = stepMedian,
            stillMin = SleepSignals.stillMinutes(context)
        )
        val clusterJson = JSONArray()
        clusters.take(6).forEach { cluster ->
            clusterJson.put(
                JSONObject()
                    .put("label", cluster.label)
                    .put("name", cluster.name)
                    .put("lat", cluster.lat)
                    .put("lon", cluster.lon)
                    .put("visits", cluster.visits)
                    .put("dwellMin", cluster.dwellMin)
                    .put("confidence", cluster.confidence)
                    .put("why", cluster.why)
            )
        }
        val suggestionJson = JSONArray()
        suggestions.forEach { line ->
            suggestionJson.put(JSONObject().put("text", line.text).put("confidence", line.confidence).put("why", line.why))
        }
        val diary = AutoInfer.diary(places, apps, usage.optInt("todayMin").takeIf { it > 0 }?.let { (it - socialMin).coerceAtLeast(0) }, socialMin.takeIf { usage.optBoolean("hasPermission") })
        return JSONObject()
            .put("diary", diary)
            .put("diaryConfidence", if (places.isEmpty() && apps.isEmpty()) 0 else 55)
            .put("sleep", last?.let { nightJson(it) } ?: JSONObject.NULL)
            .put("mood", JSONObject().put("score", mood.score).put("label", mood.label).put("confidence", mood.confidence).put("why", JSONArray(mood.why)).put("source", mood.source))
            .put("habits", JSONArray(habits))
            .put("goals", JSONArray(AutoInfer.suggestedGoals(habits, last?.durationMin, socialMin.takeIf { it > 0 }, steps, stepMedian)))
            .put("suggestions", suggestionJson)
            .put("clusters", clusterJson)
            .put("collecting", mood.confidence == 0 && visits.length() == 0 && !usage.optBoolean("hasPermission"))
            .put("stepMedian", LifeStore.prefs(context).getInt("step_median", 0).takeIf { it > 0 } ?: JSONObject.NULL)
    }

    private fun nightJson(night: SleepNight): JSONObject = JSONObject()
        .put("day", night.day)
        .put("sleepAt", night.sleepAt)
        .put("wakeAt", night.wakeAt)
        .put("sleepIst", IstCalendar.formatIst(night.sleepAt))
        .put("wakeIst", IstCalendar.formatIst(night.wakeAt))
        .put("durationMin", night.durationMin)
        .put("estimated", night.estimated)
        .put("corrected", night.corrected)
        .put("confidence", night.confidence)
        .put("source", night.source)
        .put("why", JSONArray(night.why))

    private fun notificationTotal(passive: JSONObject): Int? {
        val notes = passive.optJSONObject("notifications") ?: return null
        var total = 0
        val keys = notes.keys()
        while (keys.hasNext()) total += notes.optInt(keys.next())
        return total.takeIf { it > 0 }
    }

    private fun rememberSteps(context: Context, steps: Int) {
        val prefs = LifeStore.prefs(context)
        val day = IstCalendar.dayKey()
        if (prefs.getString("step_hist_day", "") == day) return
        val history = prefs.getString("step_hist", "")!!.split(",").mapNotNull { it.toIntOrNull() }.toMutableList()
        history += steps
        val dated = prefs.getString("step_days", "")!!.split(",").filter { it.contains(":") }.toMutableList()
        dated.removeAll { it.startsWith("$day:") }
        dated += "$day:$steps"
        val recent = history.takeLast(7)
        val median = recent.sorted()[recent.size / 2]
        prefs.edit()
            .putString("step_hist", recent.joinToString(","))
            .putString("step_days", dated.takeLast(7).joinToString(","))
            .putString("step_hist_day", day)
            .putInt("step_median", median)
            .apply()
    }

    private fun stepHistory(context: Context): JSONArray {
        val rows = JSONArray()
        LifeStore.prefs(context).getString("step_days", "")!!.split(",").forEach { item ->
            val day = item.substringBefore(":", "")
            val steps = item.substringAfter(":", "").toIntOrNull() ?: return@forEach
            if (day.isNotBlank()) rows.put(JSONObject().put("day", day).put("steps", steps))
        }
        return rows
    }

    fun sources(context: Context): JSONObject = JSONObject()
        .put("location", LifeStore.sourceOn(context, "location"))
        .put("usage", LifeStore.sourceOn(context, "usage"))
        .put("sleep", LifeStore.sourceOn(context, "sleep"))
        .put("mood", LifeStore.sourceOn(context, "mood"))
        .put("whatsapp", LifeStore.sourceOn(context, "whatsapp"))
}
