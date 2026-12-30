package com.nepalitools.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Creates reminder channels and requests public lockscreen visibility. */
@CapacitorPlugin(name = "NepaliNotifications")
public class NepaliNotifications extends Plugin {
    public NepaliNotifications() {}

    @PluginMethod
    public void ensureChannels(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            // Android 7/8 use the plugin's default notification channel.
            call.resolve(new JSObject().put("supported", false));
            return;
        }
        try {
            ensureReminderChannels(getContext());
            call.resolve(new JSObject().put("supported", true));
        } catch (RuntimeException error) {
            call.reject("Could not update reminder channels", error);
        }
    }

    static void ensureReminderChannels(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        createOrUpdate(manager, "reminders", "Reminders",
            "Bills, insurance, agreements, tasks and other Nepali Tools reminders.");
        // Household builds used this channel before the shared notification API.
        // Keep its metadata consistent; Android still controls notification visibility.
        createOrUpdate(manager, "household_reminders", "Household reminders",
            "Reminders for household bills, chores and scheduled expenses.");
    }

    private static void createOrUpdate(NotificationManager manager, String id, String name, String description) {
        NotificationChannel channel = manager.getNotificationChannel(id);
        if (channel == null) {
            channel = new NotificationChannel(id, name, NotificationManager.IMPORTANCE_HIGH);
        }
        channel.setName(name);
        channel.setDescription(description);
        channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        channel.enableVibration(true);
        manager.createNotificationChannel(channel);
    }
}
