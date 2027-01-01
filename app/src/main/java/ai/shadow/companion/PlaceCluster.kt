package ai.shadow.companion

import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.sqrt

data class PlaceVisit(
    val lat: Double,
    val lon: Double,
    val arrivedAt: Long,
    val durationMin: Int,
    val place: String
)

data class PlaceCluster(
    val label: String,
    val lat: Double,
    val lon: Double,
    val visits: Int,
    val dwellMin: Int,
    val name: String,
    val confidence: Int,
    val why: String
)

data class LocationSample(
    val lat: Double,
    val lon: Double,
    val at: Long,
    val accuracyM: Float
)

object PlaceClusterer {
    const val RADIUS_M = 200.0

    fun cluster(visits: List<PlaceVisit>, radiusM: Double = RADIUS_M): List<PlaceCluster> {
        val groups = mutableListOf<MutableList<PlaceVisit>>()
        for (visit in visits) {
            val group = groups.firstOrNull { members ->
                members.any { meters(it.lat, it.lon, visit.lat, visit.lon) <= radiusM }
            }
            if (group == null) groups += mutableListOf(visit) else group += visit
        }
        val labeled = groups.map { members -> labelGroup(members) }
        val home = labeled.filter { it.label == "Home" }.maxByOrNull { it.dwellMin }
        return labeled.map { cluster ->
            if (cluster.label == "Work" && home != null && meters(cluster.lat, cluster.lon, home.lat, home.lon) <= radiusM) {
                cluster.copy(label = "Home", name = if (cluster.name == "Work") "Home" else cluster.name)
            } else cluster
        }.sortedByDescending { it.dwellMin }
    }

    fun stayPoints(samples: List<LocationSample>, radiusM: Double = RADIUS_M, minDwellMin: Int = 15): List<PlaceVisit> {
        val ordered = samples.filter { it.accuracyM <= 0f || it.accuracyM <= 100f }.sortedBy { it.at }
        if (ordered.isEmpty()) return emptyList()
        val stays = mutableListOf<PlaceVisit>()
        var start = 0
        while (start < ordered.size) {
            var end = start
            while (end + 1 < ordered.size && meters(ordered[start].lat, ordered[start].lon, ordered[end + 1].lat, ordered[end + 1].lon) <= radiusM) {
                val gapMin = (ordered[end + 1].at - ordered[end].at) / 60000L
                if (gapMin > 45) break
                end += 1
            }
            val dwell = ((ordered[end].at - ordered[start].at) / 60000L).toInt()
            if (dwell >= minDwellMin && end > start) {
                val slice = ordered.subList(start, end + 1)
                stays += PlaceVisit(
                    lat = slice.map { it.lat }.average(),
                    lon = slice.map { it.lon }.average(),
                    arrivedAt = ordered[start].at,
                    durationMin = dwell,
                    place = ""
                )
                start = end + 1
            } else {
                start += 1
            }
        }
        return stays
    }

    fun meters(lat1: Double, lon1: Double, lat2: Double, lon2: Double): Double {
        val earth = 6371000.0
        val dLat = Math.toRadians(lat2 - lat1)
        val dLon = Math.toRadians(lon2 - lon1)
        val a = sin(dLat / 2) * sin(dLat / 2) +
            cos(Math.toRadians(lat1)) * cos(Math.toRadians(lat2)) * sin(dLon / 2) * sin(dLon / 2)
        return 2 * earth * atan2(sqrt(a), sqrt(1 - a))
    }

    private fun labelGroup(members: List<PlaceVisit>): PlaceCluster {
        val dwell = members.sumOf { it.durationMin }
        val overnightDays = members.filter { hour(it.arrivedAt) >= 21 || hour(it.arrivedAt) <= 6 }
            .map { IstCalendar.dayKey(it.arrivedAt) }
            .toSet()
        val overnight = members.filter { hour(it.arrivedAt) >= 21 || hour(it.arrivedAt) <= 6 }.sumOf { it.durationMin }
        val weekdayDays = members.filter {
            val day = java.time.Instant.ofEpochMilli(it.arrivedAt).atZone(IstCalendar.ZONE).dayOfWeek.value
            day <= 5 && hour(it.arrivedAt) in 10..17
        }.map { IstCalendar.dayKey(it.arrivedAt) }.toSet()
        val work = members.filter {
            val day = java.time.Instant.ofEpochMilli(it.arrivedAt).atZone(IstCalendar.ZONE).dayOfWeek.value
            day <= 5 && hour(it.arrivedAt) in 10..17
        }.sumOf { it.durationMin }
        val label = when {
            overnight >= 90 && overnight >= work -> "Home"
            work >= 90 -> "Work"
            members.size >= 3 -> "Frequent"
            else -> "Place"
        }
        val confidence = when (label) {
            "Home" -> (40 + overnightDays.size * 15).coerceAtMost(90)
            "Work" -> (40 + weekdayDays.size * 15).coerceAtMost(88)
            "Frequent" -> (35 + members.size * 10).coerceAtMost(80)
            else -> 30
        }
        val why = when (label) {
            "Home" -> "Overnight dwell on ${overnightDays.size} night(s), ${overnight} min inside 200 m."
            "Work" -> "Weekday daytime dwell on ${weekdayDays.size} day(s), ${work} min inside 200 m."
            "Frequent" -> "${members.size} visits inside 200 m."
            else -> "Seen, but not yet repeated enough to name."
        }
        return PlaceCluster(
            label = label,
            lat = members.map { it.lat }.average(),
            lon = members.map { it.lon }.average(),
            visits = members.size,
            dwellMin = dwell,
            name = members.maxByOrNull { it.durationMin }?.place?.ifBlank { label } ?: label,
            confidence = confidence,
            why = why
        )
    }

    private fun hour(at: Long): Int =
        java.time.Instant.ofEpochMilli(at).atZone(IstCalendar.ZONE).hour
}
