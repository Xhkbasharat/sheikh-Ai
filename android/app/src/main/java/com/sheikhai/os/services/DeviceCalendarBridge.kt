package com.sheikhai.os.services

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.provider.CalendarContract
import androidx.core.content.ContextCompat
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

data class LocalCalendarEvent(
    val id: Long,
    val title: String,
    val startTimeFormatted: String,
    val location: String
)

class DeviceCalendarBridge(private val context: Context) {

    fun hasCalendarPermission(): Boolean {
        return ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.READ_CALENDAR
        ) == PackageManager.PERMISSION_GRANTED
    }

    fun readUpcomingEvents(limit: Int = 5): List<LocalCalendarEvent> {
        if (!hasCalendarPermission()) return emptyList()

        val events = mutableListOf<LocalCalendarEvent>()
        val now = System.currentTimeMillis()
        val projection = arrayOf(
            CalendarContract.Events._ID,
            CalendarContract.Events.TITLE,
            CalendarContract.Events.DTSTART,
            CalendarContract.Events.EVENT_LOCATION
        )
        val selection = "${CalendarContract.Events.DTSTART} >= ? AND ${CalendarContract.Events.DELETED} = 0"
        val args = arrayOf(now.toString())
        val sortOrder = "${CalendarContract.Events.DTSTART} ASC"

        val fmt = SimpleDateFormat("MMM dd, HH:mm", Locale.getDefault())

        context.contentResolver.query(
            CalendarContract.Events.CONTENT_URI,
            projection,
            selection,
            args,
            sortOrder
        )?.use { cursor ->
            val idIdx = cursor.getColumnIndex(CalendarContract.Events._ID)
            val titleIdx = cursor.getColumnIndex(CalendarContract.Events.TITLE)
            val startIdx = cursor.getColumnIndex(CalendarContract.Events.DTSTART)
            val locIdx = cursor.getColumnIndex(CalendarContract.Events.EVENT_LOCATION)
            while (cursor.moveToNext() && events.size < limit) {
                val id = if (idIdx >= 0) cursor.getLong(idIdx) else 0L
                val title = if (titleIdx >= 0) cursor.getString(titleIdx) ?: "Event" else "Event"
                val dtStart = if (startIdx >= 0) cursor.getLong(startIdx) else now
                val loc = if (locIdx >= 0) cursor.getString(locIdx) ?: "" else ""
                events.add(LocalCalendarEvent(id, title, fmt.format(Date(dtStart)), loc))
            }
        }
        return events
    }
}
