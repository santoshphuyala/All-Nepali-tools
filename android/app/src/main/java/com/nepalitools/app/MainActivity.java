package com.nepalitools.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(NepaliFiles.class);
        registerPlugin(NepaliCalendar.class);
        registerPlugin(NepaliNotifications.class);
        super.onCreate(savedInstanceState);
        NepaliNotifications.ensureReminderChannels(this);
    }
}
