package io.github.pkj999.exerciselog;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.net.Uri;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONArray;
import org.json.JSONObject;

/** 홈 화면 위젯 '빠른 시작': 루틴 최대 4개(다음 차례 강조) — 줄을 누르면 그 루틴으로 바로 시작 */
public class QuickStartWidget extends AppWidgetProvider {

    static final int[] ROW = { R.id.q0, R.id.q1, R.id.q2, R.id.q3 };
    static final int[] NAME = { R.id.q0n, R.id.q1n, R.id.q2n, R.id.q3n };
    static final int[] SUB = { R.id.q0s, R.id.q1s, R.id.q2s, R.id.q3s };

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        RemoteViews v = build(c);
        for (int id : ids) m.updateAppWidget(id, v);
    }

    static void refresh(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        int[] ids = m.getAppWidgetIds(new ComponentName(c, QuickStartWidget.class));
        if (ids == null || ids.length == 0) return;
        RemoteViews v = build(c);
        for (int id : ids) m.updateAppWidget(id, v);
    }

    static RemoteViews build(Context c) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_quick);
        boolean live = WorkoutCore.live(c) != null;
        JSONArray rs;
        try {
            rs = new JSONArray(SummaryWidget.prefs(c).getString("routines", "[]"));
        } catch (Exception e) {
            rs = new JSONArray();
        }
        v.setViewVisibility(R.id.q_none, rs.length() == 0 && !live ? View.VISIBLE : View.GONE);
        v.setTextViewText(R.id.q_empty, live ? "▶ 이어하기" : "＋ 빈 운동");
        v.setOnClickPendingIntent(R.id.q_empty, SummaryWidget.open(c, live ? "exerciselog://resume" : "exerciselog://start", 20));
        v.setOnClickPendingIntent(R.id.q_root, SummaryWidget.open(c, "exerciselog://open", 21));
        for (int i = 0; i < ROW.length; i++) {
            JSONObject r = i < rs.length() ? rs.optJSONObject(i) : null;
            if (r == null) {
                v.setViewVisibility(ROW[i], View.GONE);
                continue;
            }
            boolean next = r.optBoolean("next", false);
            long last = r.optLong("last", 0);
            String sub = (next ? "다음 차례 · " : "") + (last > 0 ? SummaryWidget.ago(last) : "아직 안 함")
                + (r.optInt("n", 0) > 0 ? " · " + r.optInt("n") + "종목" : "");
            v.setViewVisibility(ROW[i], View.VISIBLE);
            v.setInt(ROW[i], "setBackgroundResource", next ? R.drawable.widget_row_next : R.drawable.widget_row);
            v.setTextViewText(NAME[i], r.optString("name", "루틴"));
            v.setTextViewText(SUB[i], sub);
            // 운동 중에 다른 루틴을 누르면 앱이 '진행 중인 운동이 있어요'로 막는다 (startWorkout)
            v.setOnClickPendingIntent(ROW[i], SummaryWidget.open(c, "exerciselog://start?r=" + Uri.encode(r.optString("id", "")), 30 + i));
        }
        return v;
    }
}
