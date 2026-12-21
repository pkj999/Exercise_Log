package io.github.pkj999.exerciselog;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.SystemClock;
import android.view.View;
import android.widget.RemoteViews;
import java.util.Calendar;
import java.util.HashMap;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * 홈 화면 위젯 '이번 주'. 내용은 앱(웹 화면)이 HomePlugin.update로 넘겨 둔 값을 쓰고,
 * 이번 주 횟수·요일 점·"N일 전"은 날짜가 바뀌어도 맞게 여기서 다시 센다 (3시간마다 + 앱이 값을 넘길 때마다 갱신).
 * 운동 중에는 '운동 중 리모컨'으로 바뀐다: 운동 시간(휴식 중이면 남은 휴식)·다음 세트·[세트 완료]/[+15초][건너뛰기].
 */
public class SummaryWidget extends AppWidgetProvider {

    static final int[] DAYS = { R.id.d0, R.id.d1, R.id.d2, R.id.d3, R.id.d4, R.id.d5, R.id.d6 };

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("home_widget", Context.MODE_PRIVATE);
    }

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        RemoteViews v = build(c);
        for (int id : ids) m.updateAppWidget(id, v);
    }

    /** 위젯 세 종류를 모두 다시 그린다 */
    static void refresh(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        int[] ids = m.getAppWidgetIds(new ComponentName(c, SummaryWidget.class));
        if (ids != null && ids.length > 0) {
            RemoteViews v = build(c);
            for (int id : ids) m.updateAppWidget(id, v);
        }
        QuickStartWidget.refresh(c);
        CalendarWidget.refresh(c);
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

    static int ymd(Calendar cal) {
        return cal.get(Calendar.YEAR) * 10000 + (cal.get(Calendar.MONTH) + 1) * 100 + cal.get(Calendar.DAY_OF_MONTH);
    }

    /** 앱이 넘긴 날짜별 기록 "yyyymmdd:분:횟수,…" → {날짜: [분, 횟수]} */
    static Map<Integer, int[]> days(Context c) {
        Map<Integer, int[]> m = new HashMap<>();
        for (String s : prefs(c).getString("days", "").split(",")) {
            String[] p = s.split(":");
            if (p.length < 3) continue;
            try {
                m.put(Integer.parseInt(p[0]), new int[] { Integer.parseInt(p[1]), Integer.parseInt(p[2]) });
            } catch (NumberFormatException e) {
                // 무시
            }
        }
        return m;
    }

    static RemoteViews build(Context c) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_summary);
        JSONObject s = WorkoutCore.live(c);
        if (s != null) {
            live(c, v, s);
            return v;
        }
        v.setViewVisibility(R.id.w_idle, View.VISIBLE);
        v.setViewVisibility(R.id.w_live, View.GONE);
        SharedPreferences p = prefs(c);
        Map<Integer, int[]> days = days(c);
        Calendar cal = Calendar.getInstance();
        cal.setTimeInMillis(weekStart());
        int today = ymd(Calendar.getInstance());
        int n = 0;
        for (int i = 0; i < 7; i++) {
            int d = ymd(cal);
            int[] x = days.get(d);
            boolean on = x != null && x[1] > 0;
            if (on) n += x[1];
            v.setInt(DAYS[i], "setBackgroundResource", on ? R.drawable.wd_on : d == today ? R.drawable.wd_today : R.drawable.wd_off);
            v.setTextColor(DAYS[i], on ? 0xFFFFFFFF : c.getColor(d == today ? R.color.widget_accent : R.color.widget_muted));
            cal.add(Calendar.DAY_OF_MONTH, 1);
        }
        boolean filled = p.contains("btn");
        int goal = p.getInt("weekGoal", 0);
        String week = goal > 0 ? "이번 주 " + n + " / " + goal + "회" : n > 0 ? "이번 주 " + n + "회" : "이번 주 아직 없음";
        if (goal > 0 && n >= goal) week = "이번 주 목표 달성 · " + n + "회";
        v.setTextViewText(R.id.w_week, week);
        int st = p.getInt("streak", 0);
        v.setTextViewText(R.id.w_streak, st > 0 ? "🔥 연속 " + st + "주" : "");
        long last = p.getLong("lastAt", 0);
        v.setTextViewText(R.id.w_sub, !filled ? "앱을 한 번 열면 내용이 채워져요"
            : last > 0 ? "마지막 · " + p.getString("lastName", "") + " · " + ago(last) : "첫 운동을 기록해 보세요");
        v.setTextViewText(R.id.w_btn, p.getString("btn", "▶ 운동 시작"));
        v.setOnClickPendingIntent(R.id.w_btn, open(c, p.getString("url", "exerciselog://open"), 1));
        v.setOnClickPendingIntent(R.id.w_root, open(c, "exerciselog://open", 2));
        return v;
    }

    /** 운동 중 리모컨 */
    static void live(Context c, RemoteViews v, JSONObject s) {
        v.setViewVisibility(R.id.w_idle, View.GONE);
        v.setViewVisibility(R.id.w_live, View.VISIBLE);
        long now = System.currentTimeMillis();
        long end = s.optLong("end", 0);
        boolean resting = end > now;
        JSONArray plan = s.optJSONArray("plan");
        JSONObject it = plan != null && plan.length() > 0 ? plan.optJSONObject(0) : null;
        String next = it == null ? "남은 세트 없음 · 앱에서 마무리하세요"
            : "다음 · " + it.optString("label", "") + (it.optString("sub", "").isEmpty() ? "" : " · " + it.optString("sub"));
        String title = s.optString("title", "운동");
        PendingIntent resume = open(c, "exerciselog://resume", 3);
        v.setOnClickPendingIntent(R.id.w_root, resume);
        v.setTextViewText(R.id.w_ln, next);
        if (resting) {
            v.setTextViewText(R.id.w_lt, "휴식 중 · " + title);
            v.setChronometer(R.id.w_chr, SystemClock.elapsedRealtime() + (end - now), null, true);
            v.setChronometerCountDown(R.id.w_chr, true);
            v.setTextViewText(R.id.w_b1, "+15초");
            v.setOnClickPendingIntent(R.id.w_b1, WorkoutCore.broadcast(c, WorkoutCore.A_PLUS));
            v.setTextViewText(R.id.w_b2, "건너뛰기");
            v.setOnClickPendingIntent(R.id.w_b2, WorkoutCore.broadcast(c, WorkoutCore.A_SKIP));
        } else {
            v.setTextViewText(R.id.w_lt, "운동 중 · " + title);
            v.setChronometer(R.id.w_chr, SystemClock.elapsedRealtime() - (now - s.optLong("start", now)), null, true);
            v.setChronometerCountDown(R.id.w_chr, false);
            v.setTextViewText(R.id.w_b1, "열기");
            v.setOnClickPendingIntent(R.id.w_b1, resume);
            boolean ok = it != null && it.optBoolean("ok", false);
            v.setTextViewText(R.id.w_b2, ok ? "세트 완료" : "앱에서 입력");
            v.setOnClickPendingIntent(R.id.w_b2, ok ? WorkoutCore.broadcast(c, WorkoutCore.A_DONE) : resume);
        }
    }
}
