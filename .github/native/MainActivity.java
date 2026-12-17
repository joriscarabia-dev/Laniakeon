package com.joriscarabia.poesiexxe;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    public static final String KEEPALIVE_CHANNEL = "poesie_keepalive_v2";

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        registerPlugin(BackgroundServicePlugin.class);
        try {
            NotificationChannel ch = new NotificationChannel(KEEPALIVE_CHANNEL,
                    "Recherche en arriere-plan", NotificationManager.IMPORTANCE_DEFAULT);
            ch.setDescription("Maintient la recherche active en arriere-plan");
            ch.setShowBadge(false);
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null) nm.createNotificationChannel(ch);
        } catch (Exception ignored) {
        }
    }
}