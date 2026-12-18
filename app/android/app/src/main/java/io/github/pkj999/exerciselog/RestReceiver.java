package io.github.pkj999.exerciselog;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.os.Build;
import android.os.Bundle;
import androidx.core.app.NotificationCompat;

/**
 * 휴식 타이머의 폰 쪽 동작을 모두 맡는다.
 * - 휴식 끝 알람: AlarmManager.setAlarmClock(알람 시계 방식) — 절전 상태에서도 제시각에 울린다
 * - 휴식 중 상단 알림: 남은 시간 카운트다운 + [+30초] [건너뛰기] 버튼
 * 버튼으로 바꾼 내용은 SharedPreferences에 남겨 두고, 앱(웹 화면)이 돌아오면 읽어 가서 맞춘다.
 */
public class RestReceiver extends BroadcastReceiver {

    static final String A_FIRE = "io.github.pkj999.exerciselog.REST_FIRE";
    static final String A_PLUS = "io.github.pkj999.exerciselog.REST_PLUS";
    static final String A_SKIP = "io.github.pkj999.exerciselog.REST_SKIP";
    static final int ID_END = 7001;
    static final int ID_TIMER = 7002;
    static final String CH_TIMER = "rest_timer";
    static final String CH_END = "rest_end";

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("rest_timer", Context.MODE_PRIVATE);
    }

    static NotificationManager nm(Context c) {
        return (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
    }

    static void ensureChannels(Context c) {
        NotificationManager nm = nm(c);
        if (nm.getNotificationChannel(CH_TIMER) == null) {
            NotificationChannel ch = new NotificationChannel(CH_TIMER, "휴식 타이머", NotificationManager.IMPORTANCE_DEFAULT);
            ch.setDescription("휴식 중 남은 시간을 상단에 보여줘요 (소리 없음)");
            ch.setSound(null, null);
            ch.enableVibration(false);
            ch.setShowBadge(false);
            nm.createNotificationChannel(ch);
        }
        if (nm.getNotificationChannel(CH_END) == null) {
            NotificationChannel ch = new NotificationChannel(CH_END, "휴식 끝 알람", NotificationManager.IMPORTANCE_HIGH);
            ch.setDescription("휴식이 끝나면 소리와 진동으로 알려줘요");
            ch.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION),
                new AudioAttributes.Builder()
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .setUsage(AudioAttributes.USAGE_NOTIFICATION_EVENT)
                    .build());
            ch.enableVibration(true);
            ch.setVibrationPattern(new long[] { 0, 300, 150, 300 });
            ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            nm.createNotificationChannel(ch);
        }
    }

    static PendingIntent broadcast(Context c, String action) {
        Intent i = new Intent(c, RestReceiver.class).setAction(action);
        return PendingIntent.getBroadcast(c, action.hashCode(), i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    static PendingIntent openApp(Context c) {
        Intent i = c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());
        if (i == null) return null;
        return PendingIntent.getActivity(c, 7000, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    /** 휴식 시작·변경: 상단 카운트다운을 띄우고 끝 알람을 (다시) 예약 */
    static void schedule(Context c, long end, String title, String body, String endBody, boolean alarm) {
        prefs(c).edit().putLong("end", end).putString("title", title).putString("body", body)
            .putString("endBody", endBody).putBoolean("alarm", alarm).apply();
        ensureChannels(c);
        nm(c).cancel(ID_END);
        showTimer(c);
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        PendingIntent fire = broadcast(c, A_FIRE);
        am.cancel(fire);
        if (!alarm) return;
        try {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms()) {
                PendingIntent show = openApp(c);
                am.setAlarmClock(new AlarmManager.AlarmClockInfo(end, show != null ? show : fire), fire);
            } else {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, end, fire);
            }
        } catch (SecurityException e) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, end, fire);
        }
    }

    /** 휴식 끝·건너뛰기: 알람 취소, 상단 알림 내림 */
    static void clear(Context c, boolean removeEndNotice) {
        prefs(c).edit().putLong("end", 0).apply();
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        am.cancel(broadcast(c, A_FIRE));
        nm(c).cancel(ID_TIMER);
        if (removeEndNotice) nm(c).cancel(ID_END);
    }

    static void showTimer(Context c) {
        SharedPreferences p = prefs(c);
        long end = p.getLong("end", 0);
        long left = end - System.currentTimeMillis();
        if (left <= 0) {
            nm(c).cancel(ID_TIMER);
            return;
        }
        Bundle extras = new Bundle();
        extras.putBoolean("android.requestPromotedOngoing", true); // 안드로이드 16+: 상태 표시줄 칩(실시간 알림) 요청
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, CH_TIMER)
            .setSmallIcon(R.drawable.ic_stat_rest)
            .setColor(0xFF1A68DB)
            .setContentTitle(p.getString("title", "휴식 중"))
            .setContentText(p.getString("body", ""))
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
            .addAction(0, "+30초", broadcast(c, A_PLUS))
            .addAction(0, "건너뛰기", broadcast(c, A_SKIP))
            .addExtras(extras);
        PendingIntent open = openApp(c);
        if (open != null) b.setContentIntent(open);
        try {
            nm(c).notify(ID_TIMER, b.build());
        } catch (SecurityException e) {
            // 알림 권한이 없으면 조용히 넘어간다
        }
    }

    @Override
    public void onReceive(Context c, Intent intent) {
        String a = intent.getAction();
        SharedPreferences p = prefs(c);
        long end = p.getLong("end", 0);
        long now = System.currentTimeMillis();
        if (A_FIRE.equals(a)) {
            if (end == 0) return;
            clear(c, false);
            ensureChannels(c);
            NotificationCompat.Builder b = new NotificationCompat.Builder(c, CH_END)
                .setSmallIcon(R.drawable.ic_stat_rest)
                .setColor(0xFF1A68DB)
                .setContentTitle("휴식 끝!")
                .setContentText(p.getString("endBody", "다음 세트를 시작하세요"))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setAutoCancel(true);
            PendingIntent open = openApp(c);
            if (open != null) b.setContentIntent(open);
            try {
                nm(c).notify(ID_END, b.build());
            } catch (SecurityException e) {
                // 알림 권한 없음
            }
        } else if (A_PLUS.equals(a)) {
            if (end == 0) return;
            long ne = Math.max(end, now) + 30000;
            p.edit().putLong("actEnd", ne).putLong("actAt", now).apply();
            schedule(c, ne, p.getString("title", "휴식 중"), p.getString("body", ""), p.getString("endBody", ""), p.getBoolean("alarm", true));
            RestTimerPlugin.emit(c);
        } else if (A_SKIP.equals(a)) {
            if (end == 0) return;
            p.edit().putLong("actEnd", 0).putLong("actAt", now).apply();
            clear(c, true);
            RestTimerPlugin.emit(c);
        }
    }
}
