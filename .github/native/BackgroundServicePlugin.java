package com.joriscarabia.poesiexxe;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "BackgroundKeep")
public class BackgroundServicePlugin extends Plugin {

    @PluginMethod
    public void requestNotifications(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33) {
            Context ctx = getContext();
            Activity activity = getActivity();
            String perm = "android.permission.POST_NOTIFICATIONS";
            try {
                boolean granted = ctx.checkSelfPermission(perm) == PackageManager.PERMISSION_GRANTED;
                if (!granted && activity != null) {
                    activity.requestPermissions(new String[]{perm}, 4242);
                }
            } catch (Exception ignored) {
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void start(PluginCall call) {
        String text = call.getString("text", "Recherche en cours...");
        try {
            Intent i = new Intent(getContext(), KeepAliveService.class);
            i.putExtra("text", text);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                getContext().startForegroundService(i);
            } else {
                getContext().startService(i);
            }
        } catch (Exception e) {
            call.reject("start failed: " + e.getMessage());
            return;
        }
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        try {
            getContext().stopService(new Intent(getContext(), KeepAliveService.class));
        } catch (Exception ignored) {
        }
        call.resolve();
    }
}
