package io.github.pkj999.exerciselog;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.widget.RemoteViews;
import java.util.Calendar;

/**
 * 홈 화면 위젯. 내용은 앱(웹 화면)이 HomePlugin.update로 넘겨 둔 값을 쓰고,
 * "이번 주 N회"·"N일 전"은 날짜가 바뀌어도 맞게 여기서 다시 센다 (3시간마다 + 앱이 값을 넘길 때마다 갱신).
 */
public class SummaryWidget extends AppWidgetProvider {

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("home_widget", Context.MODE_PRIVATE);
    }

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        RemoteViews v = build(c);
        for (int id : ids) m.updateAppWidget(id, v);
    }

    static void refresh(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        int[] ids = m.getAppWidgetIds(new ComponentName(c, SummaryWidget.class));
        if (ids == null || ids.length == 0) return;
        RemoteViews v = build(c);
        for (int id : ids) m.updateAppWidget(id, v);
    }

    static PendingIntent open(Context c, String url, int code) {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url)).setClass(c, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(c, code, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    static long dayStart(long ms) {
        Calendar cal = Calendar.getInstance();
        cal.setTimeInMillis(ms);
        cal.set(Calendar.HOUR_OF_DAY, 0);
        cal.set(Calendar.MINUTE, 0);
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        return cal.getTimeInMillis();
    }

    static long weekStart() {
        Calendar cal = Calendar.getInstance();
        cal.setTimeInMillis(dayStart(System.currentTimeMillis()));
        while (cal.get(Calendar.DAY_OF_WEEK) != Calendar.MONDAY) cal.add(Calendar.DAY_OF_MONTH, -1);
        return cal.getTimeInMillis();
    }

    static String ago(long ms) {
        long days = Math.round((dayStart(System.currentTimeMillis()) - dayStart(ms)) / 86400000.0);
        if (days <= 0) return "오늘";
        if (days == 1) return "어제";
        return days + "일 전";
    }

    static RemoteViews build(Context c) {
        SharedPreferences p = prefs(c);
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_summary);
        long ws = weekStart();
        int n = 0;
        for (String s : p.getString("recent", "").split(",")) {
            try {
                if (!s.isEmpty() && Long.parseLong(s) >= ws) n++;
            } catch (NumberFormatException e) {
                // 무시
            }
        }
        boolean filled = p.contains("btn");
        String goal = p.getString("goal", "");
        v.setTextViewText(R.id.w_week, n > 0 ? "이번 주 " + n + "회" + goal : "이번 주 아직 없음" + goal);
        long last = p.getLong("lastAt", 0);
        v.setTextViewText(R.id.w_sub, !filled ? "앱을 한 번 열면 내용이 채워져요"
            : last > 0 ? "마지막 · " + p.getString("lastName", "") + " · " + ago(last) : "첫 운동을 기록해 보세요");
        v.setTextViewText(R.id.w_btn, p.getString("btn", "▶ 운동 시작"));
        v.setOnClickPendingIntent(R.id.w_btn, open(c, p.getString("url", "exerciselog://open"), 1));
        v.setOnClickPendingIntent(R.id.w_root, open(c, "exerciselog://open", 2));
        return v;
    }
}
