package ai.shadow.companion

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class AutoInferTest {
    @Test
    fun clustersHomeWorkAndFrequentFromSyntheticVisits() {
        val night = ist("2027-01-04T22:10:00")
        val work = ist("2027-01-05T11:00:00")
        val gym = ist("2027-01-05T18:30:00")
        val visits = listOf(
            PlaceVisit(19.07, 72.87, night, 420, "Home lane"),
            PlaceVisit(19.0704, 72.8703, night + 86_400_000, 400, "Home lane"),
            PlaceVisit(19.12, 72.90, work, 300, "Office"),
            PlaceVisit(19.1202, 72.9001, work + 86_400_000, 280, "Office"),
            PlaceVisit(19.20, 72.84, gym, 40, "Gym"),
            PlaceVisit(19.2001, 72.8402, gym + 86_400_000, 35, "Gym"),
            PlaceVisit(19.2002, 72.8401, gym + 172_800_000, 30, "Gym")
        )
        val clusters = PlaceClusterer.cluster(visits)
        assertTrue(clusters.any { it.label == "Home" })
        assertTrue(clusters.any { it.label == "Work" })
        assertTrue(clusters.any { it.label == "Frequent" && it.visits >= 3 })
    }

    @Test
    fun healthConnectSleepOutranksTheScreenHeuristic() {
        val heuristic = SleepNight("2027-01-02", 1, 2, 400, true, false, 50, "screen_gap", listOf("gap"))
        val health = SleepNight("2027-01-02", 1, 2, 430, false, false, 90, "health_connect", listOf("Health Connect"))
        val api = SleepNight("2027-01-02", 1, 2, 420, true, false, 80, "sleep_api", listOf("Sleep API"))
        val chosen = AutoInfer.chooseSleep(null, health, api, heuristic)
        assertEquals("health_connect", chosen?.source)
        assertEquals("sleep_api", AutoInfer.chooseSleep(null, null, api, heuristic)?.source)
        assertEquals("user_correction", AutoInfer.chooseSleep(heuristic.copy(corrected = true, source = "user_correction"), health, api, heuristic)?.source)
    }

    @Test
    fun stayPointsNeedDwellInsideTwoHundredMeters() {
        val start = ist("2027-01-02T11:00:00")
        val samples = listOf(
            LocationSample(19.12, 72.90, start, 20f),
            LocationSample(19.1202, 72.9001, start + 20 * 60_000, 18f),
            LocationSample(19.20, 72.84, start + 40 * 60_000, 15f)
        )
        val stays = PlaceClusterer.stayPoints(samples)
        assertEquals(1, stays.size)
        assertTrue(stays[0].durationMin >= 15)
    }

    @Test
    fun suggestionsNameTheMeasuredLateNightMinutes() {
        val rows = AutoInfer.suggestions(360, 45, 80, "Instagram", 900, 5000, 80)
        assertTrue(rows.any { it.text.contains("45 min") && it.confidence > 0 && it.why.isNotBlank() })
        assertTrue(rows.any { it.text.contains("Instagram") })
    }

    @Test
    fun sleepAndMoodStayHonestWithoutEnoughSignals() {
        val sleep = ist("2027-01-01T23:10:00")
        val wake = ist("2027-01-02T07:05:00")
        val nights = AutoInfer.sleepFromSignals(
            listOf(LifeEvent("screen_off", sleep), LifeEvent("charge_on", sleep + 60_000), LifeEvent("unlock", wake)),
            stillDuringNight = true,
            charging = true
        )
        assertEquals(1, nights.size)
        val collecting = AutoInfer.mood(null, null, null, null, null, null)
        assertEquals(0, collecting.confidence)
        val scored = AutoInfer.mood(310, 200, 0.4, 50, 2, 800)
        assertTrue(scored.confidence >= 50)
        assertTrue(scored.why.any { it.contains("Confidence") })
    }

    private fun ist(local: String): Long =
        java.time.LocalDateTime.parse(local).atZone(IstCalendar.ZONE).toInstant().toEpochMilli()
}
