package ai.shadow.companion

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.provider.ContactsContract
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar

object ContactBirthdays {
    fun upcoming(context: Context): JSONObject {
        val allowed = ContextCompat.checkSelfPermission(context, Manifest.permission.READ_CONTACTS) == PackageManager.PERMISSION_GRANTED
        val json = JSONObject().put("hasPermission", allowed).put("items", JSONArray())
        if (!allowed) return json
        val items = JSONArray()
        val projection = arrayOf(
            ContactsContract.CommonDataKinds.Event.DISPLAY_NAME,
            ContactsContract.CommonDataKinds.Event.START_DATE,
            ContactsContract.CommonDataKinds.Event.TYPE
        )
        val cursor = context.contentResolver.query(
            ContactsContract.Data.CONTENT_URI,
            projection,
            "${ContactsContract.Data.MIMETYPE}=? AND ${ContactsContract.CommonDataKinds.Event.TYPE}=?",
            arrayOf(
                ContactsContract.CommonDataKinds.Event.CONTENT_ITEM_TYPE,
                ContactsContract.CommonDataKinds.Event.TYPE_BIRTHDAY.toString()
            ),
            null
        ) ?: return json
        val today = Calendar.getInstance()
        cursor.use {
            while (it.moveToNext() && items.length() < 8) {
                val name = it.getString(0).orEmpty()
                val start = it.getString(1).orEmpty()
                if (name.isBlank() || start.isBlank()) continue
                if (!withinWeek(start, today)) continue
                items.put(JSONObject().put("name", name).put("date", start))
            }
        }
        return json.put("items", items)
    }

    private fun withinWeek(start: String, today: Calendar): Boolean {
        val parts = start.split("-").mapNotNull { it.toIntOrNull() }
        if (parts.size < 2) return false
        val month = parts[parts.size - 2]
        val day = parts[parts.size - 1]
        val next = today.clone() as Calendar
        next.set(Calendar.MONTH, month - 1)
        next.set(Calendar.DAY_OF_MONTH, day)
        if (next.before(today)) next.add(Calendar.YEAR, 1)
        val days = ((next.timeInMillis - today.timeInMillis) / 86_400_000L).toInt()
        return days in 0..7
    }
}
