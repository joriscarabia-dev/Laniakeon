package com.joriscarabia.poesiexxe;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Handler;
import android.os.PowerManager;
import android.net.Uri;
import android.provider.Settings;
import android.os.Looper;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "BackgroundKeep")
public class BackgroundServicePlugin extends Plugin {

    private Handler heartHandler;
    private Runnable heartRunnable;

    private void startHeartbeat() {
        stopHeartbeat();
        if (bridge == null || bridge.getWebView() == null) {
            return;
        }
        heartHandler = new Handler(Looper.getMainLooper());
        heartRunnable = new Runnable() {
            @Override
            public void run() {
                try {
                    bridge.getWebView().evaluateJavascript(
                            "window.__bgTick && window.__bgTick()", null);
                } catch (Exception ignored) {
                }
                if (heartHandler != null) {
                    heartHandler.postDelayed(this, 1000);
                }
            }
        };
        heartHandler.post(heartRunnable);
    }

    private void stopHeartbeat() {
        if (heartHandler != null) {
            heartHandler.removeCallbacksAndMessages(null);
            heartHandler = null;
        }
        heartRunnable = null;
    }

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
        startHeartbeat();
        call.resolve();
    }

    @PluginMethod
    public void update(PluginCall call) {
        String text = call.getString("text", "");
        if (text == null || text.length() == 0) {
            call.resolve();
            return;
        }
        try {
            if (KeepAliveService.isRunning()) {
                KeepAliveService.updateText(getContext(), text);
            } else {
                Intent i = new Intent(getContext(), KeepAliveService.class);
                i.putExtra("text", text);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    getContext().startForegroundService(i);
                } else {
                    getContext().startService(i);
                }
            }
        } catch (Exception ignored) {
        }
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        stopHeartbeat();
        try {
            getContext().stopService(new Intent(getContext(), KeepAliveService.class));
        } catch (Exception ignored) {
        }
        call.resolve();
    }

    @PluginMethod
    public void requestBatteryExemption(PluginCall call) {
        boolean ignoring = false;
        try {
            Context ctx = getContext();
            String pkg = ctx.getPackageName();
            PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
            ignoring = pm != null && pm.isIgnoringBatteryOptimizations(pkg);
            Activity activity = getActivity();
            if (!ignoring && activity != null) {
                try {
                    activity.startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                            Uri.parse("package:" + pkg)));
                } catch (Exception e) {
                    activity.startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                            Uri.parse("package:" + pkg)));
                }
            }
        } catch (Exception ignored) {
        }
        JSObject r = new JSObject();
        r.put("ignoring", ignoring);
        call.resolve(r);
    }

    @PluginMethod
    public void openNotificationSettings(PluginCall call) {
        try {
            Activity activity = getActivity();
            Context ctx = getContext();
            if (activity != null) {
                Intent i;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                    i.putExtra(Settings.EXTRA_APP_PACKAGE, ctx.getPackageName());
                } else {
                    i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                            Uri.parse("package:" + ctx.getPackageName()));
                }
                activity.startActivity(i);
            }
        } catch (Exception ignored) {
        }
        call.resolve();
    }
}
