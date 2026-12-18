package io.github.pkj999.exerciselog;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import androidx.core.app.NotificationCompat;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * 휴식 중 폰 상단(알림창·잠금화면, 지원 기기는 상태 표시줄 칩)에 남은 시간이 줄어드는 타이머를 띄운다.
 * 소리 없는 진행 중 알림이며, 휴식이 끝나는 시각에 저절로 사라진다. 끝 알람 자체는 LocalNotifications가 울린다.
 */
@CapacitorPlugin(name = "RestTimer")
public class RestTimerPlugin extends Plugin {

    private static final String CHANNEL = "rest_timer";
    private static final int ID = 7002;

    private NotificationManager nm() {
        return (NotificationManager) getContext().getSystemService(Context.NOTIFICATION_SERVICE);
    }

    @PluginMethod
    public void start(PluginCall call) {
        Context ctx = getContext();
        NotificationManager nm = nm();
        long end = call.getDouble("end", 0.0).longValue();
        long left = end - System.currentTimeMillis();
        if (left <= 0) {
            nm.cancel(ID);
            call.resolve();
            return;
        }
        if (nm.getNotificationChannel(CHANNEL) == null) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "휴식 타이머", NotificationManager.IMPORTANCE_DEFAULT);
            ch.setDescription("휴식 중 남은 시간을 상단에 보여줘요 (소리 없음)");
            ch.setSound(null, null);
            ch.enableVibration(false);
            ch.setShowBadge(false);
            nm.createNotificationChannel(ch);
        }
        Intent open = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        PendingIntent pi = open == null ? null
            : PendingIntent.getActivity(ctx, ID, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Bundle extras = new Bundle();
        extras.putBoolean("android.requestPromotedOngoing", true); // 안드로이드 16+: 상태 표시줄 칩(실시간 알림) 요청
        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_rest)
            .setColor(0xFF1A68DB)
            .setContentTitle(call.getString("title", "휴식 중"))
            .setContentText(call.getString("body", ""))
            .setOngoing(true)
            .setSilent(true)
            .setOnlyAlertOnce(true)
            .setShowWhen(true)
            .setWhen(end)
            .setUsesChronometer(true)
            .setChronometerCountDown(true)
            .setTimeoutAfter(left)
            .setCategory(NotificationCompat.CATEGORY_STOPWATCH)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .addExtras(extras);
        if (pi != null) b.setContentIntent(pi);
        try {
            nm.notify(ID, b.build());
        } catch (SecurityException e) {
            // 알림 권한이 없으면 조용히 넘어간다
        }
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        nm().cancel(ID);
        call.resolve();
    }
}
