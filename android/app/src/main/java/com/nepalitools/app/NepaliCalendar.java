package com.nepalitools.app;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.provider.CalendarContract;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Calendar;
import java.util.TimeZone;

/**
 * Hands one all-day event to the system calendar app. The user confirms the save there,
 * so the app needs no calendar permission and never reads or changes existing events.
 */
@CapacitorPlugin(name = "NepaliCalendar")
public class NepaliCalendar extends Plugin {
    private static final long DAY_MS = 24L * 60 * 60 * 1000;

    @PluginMethod
    public void addEvent(PluginCall call) {
        String title = call.getString("title", "Reminder");
        String notes = call.getString("notes", "");
        String date = call.getString("date", "");
        if (date == null || !date.matches("\\d{4}-\\d{2}-\\d{2}")) {
            call.reject("Invalid date");
            return;
        }
        int year = Integer.parseInt(date.substring(0, 4));
        int month = Integer.parseInt(date.substring(5, 7));
        int day = Integer.parseInt(date.substring(8, 10));

        // All-day events are stored as UTC midnight.
        Calendar utc = Calendar.getInstance(TimeZone.getTimeZone("UTC"));
        utc.clear();
        utc.set(year, month - 1, day);
        long start = utc.getTimeInMillis();

        Intent intent = new Intent(Intent.ACTION_INSERT)
            .setData(CalendarContract.Events.CONTENT_URI)
            .putExtra(CalendarContract.Events.TITLE, title)
            .putExtra(CalendarContract.Events.DESCRIPTION, notes)
            .putExtra(CalendarContract.EXTRA_EVENT_ALL_DAY, true)
            .putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, start)
            .putExtra(CalendarContract.EXTRA_EVENT_END_TIME, start + DAY_MS);

        getBridge().executeOnMainThread(() -> {
            try {
                getActivity().startActivity(intent);
                call.resolve();
            } catch (ActivityNotFoundException error) {
                call.reject("No calendar app is installed", error);
            }
        });
    }
}
