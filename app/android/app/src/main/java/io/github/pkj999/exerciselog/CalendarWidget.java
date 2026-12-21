package io.github.pkj999.exerciselog;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RectF;
import android.widget.RemoteViews;
import java.util.Calendar;
import java.util.Map;

/**
 * 홈 화면 위젯 '운동 달력': 최근 16주(+이번 주)를 7줄(월~일) 칸으로 — 운동한 날은 시간이 길수록 진하게.
 * 그림(Bitmap)을 여기서 그려 넣는다. 날짜가 바뀌어도 맞게 3시간마다 + 앱이 값을 넘길 때마다 다시 그림.
 */
public class CalendarWidget extends AppWidgetProvider {

    static final int WEEKS = 17;

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        RemoteViews v = build(c);
        for (int id : ids) m.updateAppWidget(id, v);
    }

    static void refresh(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        int[] ids = m.getAppWidgetIds(new ComponentName(c, CalendarWidget.class));
        if (ids == null || ids.length == 0) return;
        RemoteViews v = build(c);
        for (int id : ids) m.updateAppWidget(id, v);
    }

    static int level(int[] x) {
        if (x == null || x[1] <= 0) return 0;
        int min = x[0];
        if (min <= 0) return 2;          // 소요 시간을 모르는 기록
        if (min < 30) return 1;
        if (min < 60) return 2;
        if (min < 90) return 3;
        return 4;
    }

    static RemoteViews build(Context c) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_calendar);
        Map<Integer, int[]> days = SummaryWidget.days(c);
        int accent = c.getColor(R.color.widget_accent), off = c.getColor(R.color.widget_dot_off), muted = c.getColor(R.color.widget_muted);
        int cell = 30, gap = 6, top = 30;
        int w = WEEKS * (cell + gap) - gap, h = top + 7 * (cell + gap) - gap;
        Bitmap bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas cv = new Canvas(bmp);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        Paint tp = new Paint(Paint.ANTI_ALIAS_FLAG);
        tp.setColor(muted);
        tp.setTextSize(22);
        Calendar cal = Calendar.getInstance();
        cal.setTimeInMillis(SummaryWidget.weekStart());
        cal.add(Calendar.DAY_OF_MONTH, -7 * (WEEKS - 1));
        int today = SummaryWidget.ymd(Calendar.getInstance());
        int count = 0, active = 0, lastMonth = -1;
        float lastLabelX = -100;
        for (int wk = 0; wk < WEEKS; wk++) {
            float x = wk * (cell + gap);
            for (int d = 0; d < 7; d++) {
                int key = SummaryWidget.ymd(cal);
                if (d == 0 || cal.get(Calendar.DAY_OF_MONTH) == 1) {
                    int mo = cal.get(Calendar.MONTH);
                    if (mo != lastMonth && x - lastLabelX > 60) {
                        cv.drawText((mo + 1) + "월", x, 22, tp);
                        lastLabelX = x;
                    }
                    lastMonth = mo;
                }
                if (key > today) {
                    cal.add(Calendar.DAY_OF_MONTH, 1);
                    continue;   // 아직 안 온 날은 비워 둔다
                }
                int[] info = days.get(key);
                int lv = level(info);
                if (info != null && info[1] > 0) {
                    count += info[1];
                    active++;
                }
                p.setStyle(Paint.Style.FILL);
                p.setColor(lv == 0 ? off : Color.argb(new int[] { 0, 90, 150, 205, 255 }[lv], Color.red(accent), Color.green(accent), Color.blue(accent)));
                RectF r = new RectF(x, top + d * (cell + gap), x + cell, top + d * (cell + gap) + cell);
                cv.drawRoundRect(r, 7, 7, p);
                if (key == today) {
                    p.setStyle(Paint.Style.STROKE);
                    p.setStrokeWidth(3);
                    p.setColor(accent);
                    r.inset(1.5f, 1.5f);
                    cv.drawRoundRect(r, 6, 6, p);
                }
                cal.add(Calendar.DAY_OF_MONTH, 1);
            }
        }
        boolean filled = SummaryWidget.prefs(c).contains("btn");
        v.setTextViewText(R.id.c_title, "운동 달력 · 최근 " + WEEKS + "주");
        v.setTextViewText(R.id.c_sub, filled ? active + "일 · " + count + "회" : "앱을 한 번 열어 주세요");
        v.setImageViewBitmap(R.id.c_img, bmp);
        v.setOnClickPendingIntent(R.id.c_root, SummaryWidget.open(c, "exerciselog://history", 40));
        return v;
    }
}
