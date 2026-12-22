package io.github.pkj999.exerciselog;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * 진행 중 운동의 폰 쪽 상태 (ver.35~). 웹 화면이 update로 넘긴 내용을 들고 있다가
 * 상단 알림·위젯의 버튼([세트 완료] [−15초] [+15초] [건너뛰기])을 눌렀을 때 여기서 바로 처리한다.
 * 처리한 내용은 큐(q)에 쌓아 두고 웹 화면이 state({consume})로 가져가 기록에 반영한다.
 *
 * 상태(s): {start, title, end, total, plan:[{bi,si,label,sub,rest,ok}], alarm, ongoing, endBody, seq, firedEnd}
 *  - seq: 폰에서 버튼으로 바꿀 때마다 1씩 오른다. 웹 화면이 그 값을 보기 전(seen < seq)에 보낸 update는
 *    휴식·세트 목록을 덮어쓰지 않는다 — 버튼으로 바꾼 걸 예전 값으로 되돌리지 않게.
 */
public class WorkoutCore {

    static final String A_FIRE = "io.github.pkj999.exerciselog.WO_FIRE";
    static final String A_DONE = "io.github.pkj999.exerciselog.WO_DONE";
    static final String A_MINUS = "io.github.pkj999.exerciselog.WO_MINUS";
    static final String A_PLUS = "io.github.pkj999.exerciselog.WO_PLUS";
    static final String A_SKIP = "io.github.pkj999.exerciselog.WO_SKIP";
    static final String A_MORE = "io.github.pkj999.exerciselog.WO_MORE";      // 휴식 끝 알림의 [30초 더]
    static final String A_HUSH = "io.github.pkj999.exerciselog.WO_HUSH";      // 휴식 끝 알림을 누르거나 지움 → 소리 끔
    static final String CH_ALERT = "rest_alert";   // 휴식 끝 (소리는 AlarmPlayer가 직접 — 채널은 화면 표시만)
    static final int ID_LIVE = 7002;               // 운동 중 상단 알림 (서비스)
    static final int ID_END = 7001;                // 휴식 끝 알림

    private static final Object LOCK = new Object();

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("workout", Context.MODE_PRIVATE);
    }

    static JSONObject load(Context c) {
        String s = prefs(c).getString("s", null);
        if (s == null) return null;
        try {
            return new JSONObject(s);
        } catch (JSONException e) {
            return null;
        }
    }

    /** 진짜 운동이 진행 중인지 (알람 시험이 아니고) — 위젯이 '운동 중 리모컨'으로 바뀔지 */
    static JSONObject live(Context c) {
        JSONObject s = load(c);
        return s != null && !s.optBoolean("test", false) ? s : null;
    }

    static void store(Context c, JSONObject s) {
        prefs(c).edit().putString("s", s == null ? null : s.toString()).apply();
    }

    static JSONArray queue(Context c) {
        try {
            return new JSONArray(prefs(c).getString("q", "[]"));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    static void push(Context c, JSONObject item) {
        JSONArray q = queue(c);
        q.put(item);
        prefs(c).edit().putString("q", q.toString()).apply();
    }

    static void ensureChannel(Context c) {
        NotificationManager nm = RestReceiver.nm(c);
        RestReceiver.ensureChannels(c);   // 운동 중 알림은 예전 '휴식 타이머' 채널을 그대로 쓴다 (잠금화면 설정 유지)
        if (nm.getNotificationChannel(CH_ALERT) == null) {
            NotificationChannel ch = new NotificationChannel(CH_ALERT, "휴식 끝 알림", NotificationManager.IMPORTANCE_HIGH);
            ch.setDescription("휴식이 끝나면 화면 위에 띄워요. 소리·진동은 앱 설정의 '알람 소리'를 따라요");
            ch.setSound(null, null);
            ch.enableVibration(false);
            ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            nm.createNotificationChannel(ch);
        }
    }

    // ---------------- 웹 화면에서 ----------------

    /** 웹 화면이 보낸 진행 중 운동 상태를 받는다 */
    static void update(Context c, JSONObject in) {
        synchronized (LOCK) {
            JSONObject s = load(c);
            if (s == null) s = new JSONObject();
            long now = System.currentTimeMillis();
            if (s.optLong("start", 0) != in.optLong("start", 0)) {
                // 다른 운동 — 예전 운동이 남긴 상태·큐는 버린다
                s = new JSONObject();
                prefs(c).edit().remove("q").apply();
            }
            int seq = s.optInt("seq", 0);
            try {
                s.put("start", in.optLong("start", s.optLong("start", now)));
                s.put("title", in.optString("title", "운동 중"));
                s.put("alarm", in.optBoolean("alarm", true));
                s.put("ongoing", in.optBoolean("ongoing", true));
                s.put("endBody", in.optString("endBody", "다음 세트를 시작하세요"));
                s.put("test", in.optBoolean("test", false));
                s.put("full", in.optBoolean("full", true));   // 잠금화면에서 휴식 끝을 크게 (RestEndActivity)   // 설정의 '알람 시험' — 위젯은 운동 중으로 바꾸지 않는다
                if (in.optInt("seen", 0) >= seq) {
                    long end = in.optLong("end", 0);
                    if (end <= now || end == s.optLong("firedEnd", -1)) end = 0;
                    s.put("end", end);
                    s.put("total", in.optInt("total", 0));
                    JSONArray plan = in.optJSONArray("plan");
                    s.put("plan", plan != null ? plan : new JSONArray());
                }
                s.put("seq", seq);
            } catch (JSONException e) {
                return;
            }
            store(c, s);
            schedule(c, s);
        }
        changed(c, false);
    }

    /** 운동을 끝냈거나 취소함 */
    static void stop(Context c) {
        synchronized (LOCK) {
            store(c, null);
            prefs(c).edit().remove("q").apply();
            cancelAlarm(c);
        }
        AlarmPlayer.stop();
        RestReceiver.nm(c).cancel(ID_END);
        WorkoutService.stopIt(c);
        RestReceiver.nm(c).cancel(ID_LIVE);
        SummaryWidget.refresh(c);
    }

    /** 웹 화면이 '휴식 끝'을 확인함(앱을 만지거나 돌아옴) — 소리를 멈추고 끝 알림을 내린다 */
    static void ack(Context c) {
        AlarmPlayer.stop();
        RestReceiver.nm(c).cancel(ID_END);
    }

    static JSONObject state(Context c, boolean consume) {
        JSONObject r = new JSONObject();
        synchronized (LOCK) {
            JSONObject s = load(c);
            try {
                r.put("v", 4);
                r.put("on", s != null);
                r.put("seq", s != null ? s.optInt("seq", 0) : 0);
                r.put("end", s != null ? s.optLong("end", 0) : 0);
                r.put("total", s != null ? s.optInt("total", 0) : 0);
                r.put("q", queue(c));
            } catch (JSONException e) {
                // 무시
            }
            if (consume) prefs(c).edit().remove("q").apply();
        }
        return r;
    }

    // ---------------- 알림·위젯 버튼 ----------------

    static void act(Context c, String a) {
        if (A_FIRE.equals(a)) {
            fire(c);
            return;
        }
        if (A_HUSH.equals(a)) {
            AlarmPlayer.stop();
            return;
        }
        boolean hit = false;
        synchronized (LOCK) {
            JSONObject s = load(c);
            if (s == null) return;
            long now = System.currentTimeMillis();
            long end = s.optLong("end", 0);
            boolean resting = end > now;
            try {
                if (A_DONE.equals(a)) {
                    JSONArray plan = s.optJSONArray("plan");
                    JSONObject it = plan != null && plan.length() > 0 ? plan.optJSONObject(0) : null;
                    if (it != null && it.optBoolean("ok", false)) {
                        JSONArray rest = new JSONArray();
                        for (int i = 1; i < plan.length(); i++) rest.put(plan.get(i));
                        s.put("plan", rest);
                        push(c, new JSONObject().put("t", "done").put("bi", it.optInt("bi")).put("si", it.optInt("si")).put("at", now));
                        int sec = it.optInt("rest", 0);
                        s.put("end", sec > 0 ? now + sec * 1000L : 0);
                        s.put("total", sec > 0 ? sec : 0);
                        hit = true;
                    }
                } else if (A_PLUS.equals(a) && resting) {
                    s.put("end", end + 15000);
                    s.put("total", s.optInt("total", 0) + 15);
                    hit = true;
                } else if (A_MINUS.equals(a) && resting) {
                    long ne = end - 15000;
                    s.put("end", ne > now + 1000 ? ne : 0);
                    s.put("total", Math.max(1, s.optInt("total", 0) - 15));
                    hit = true;
                } else if (A_SKIP.equals(a) && resting) {
                    s.put("end", 0);
                    hit = true;
                } else if (A_MORE.equals(a) && !resting) {
                    s.put("end", now + 30000);
                    s.put("total", 30);
                    hit = true;
                }
                if (!hit) return;
                s.put("seq", s.optInt("seq", 0) + 1);
            } catch (JSONException e) {
                return;
            }
            store(c, s);
            schedule(c, s);
        }
        AlarmPlayer.stop();
        RestReceiver.nm(c).cancel(ID_END);
        changed(c, true);
    }

    /** 휴식 끝 — 서비스의 타이머와 알람 시계(AlarmManager) 중 먼저 온 쪽이 한 번만 울린다 */
    static void fire(Context c) {
        JSONObject s;
        String next = null;
        synchronized (LOCK) {
            s = load(c);
            if (s == null) return;
            long end = s.optLong("end", 0);
            long now = System.currentTimeMillis();
            if (end == 0 || now < end - 1500) return;   // 이미 울렸거나, 휴식이 늘어나 아직 아님
            try {
                s.put("end", 0);
                s.put("firedEnd", end);
            } catch (JSONException e) {
                return;
            }
            store(c, s);
            cancelAlarm(c);
            JSONArray plan = s.optJSONArray("plan");
            JSONObject it = plan != null && plan.length() > 0 ? plan.optJSONObject(0) : null;
            if (it != null) next = it.optString("label", "") + (it.optString("sub", "").isEmpty() ? "" : " · " + it.optString("sub"));
        }
        if (s.optBoolean("alarm", true)) {
            boolean insist = RestReceiver.prefs(c).getBoolean("insistent", false);
            AlarmPlayer.play(c, insist);
            ensureChannel(c);
            Notification.Builder b = new Notification.Builder(c, CH_ALERT)
                .setSmallIcon(R.drawable.ic_stat_rest)
                .setColor(0xFF1A68DB)
                .setContentTitle("휴식 끝!")
                .setContentText(next != null ? "다음 · " + next : s.optString("endBody", "다음 세트를 시작하세요"))
                .setCategory(Notification.CATEGORY_ALARM)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setAutoCancel(true)
                .setTimeoutAfter(10 * 60000)
                .setDeleteIntent(broadcast(c, A_HUSH))
                .addAction(act("30초 더 쉬기", broadcast(c, A_MORE)));
            if (insist) b.addAction(act("소리 끄기", broadcast(c, A_HUSH)));
            PendingIntent open = openApp(c, "exerciselog://resume", 7010);
            if (open != null) b.setContentIntent(open);
            if (s.optBoolean("full", true)) {
                // 잠금화면이면 화면을 켜고 크게, 폰을 쓰는 중이면 배너로 (안드로이드가 고른다). 권한이 없으면 그냥 알림
                Intent fi = new Intent(c, RestEndActivity.class).putExtra("next", next != null ? next : "")
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION);
                b.setFullScreenIntent(PendingIntent.getActivity(c, 7013, fi, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT), true);
            }
            try {
                RestReceiver.nm(c).notify(ID_END, b.build());
            } catch (SecurityException e) {
                // 알림 권한 없음 — 소리·진동은 이미 냈다
            }
        }
        changed(c, false);
        // 웹 화면이 떠 있으면 자기 타이머로도 끝을 알아채므로 이벤트는 보내지 않는다
    }

    // ---------------- 알람 예약 ----------------

    static PendingIntent broadcast(Context c, String action) {
        Intent i = new Intent(c, WorkoutReceiver.class).setAction(action);
        return PendingIntent.getBroadcast(c, action.hashCode(), i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    static PendingIntent openApp(Context c, String url, int code) {
        return SummaryWidget.open(c, url, code);
    }

    static void cancelAlarm(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        am.cancel(broadcast(c, A_FIRE));
    }

    /** 휴식 중이면 알람 시계 방식으로 끝 시각을 예약 — 서비스가 죽어도 이 알람이 대신 울린다 */
    static void schedule(Context c, JSONObject s) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        PendingIntent fire = broadcast(c, A_FIRE);
        am.cancel(fire);
        long end = s.optLong("end", 0);
        if (end <= System.currentTimeMillis() || !s.optBoolean("alarm", true)) return;
        try {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms()) {
                PendingIntent show = openApp(c, "exerciselog://resume", 7011);
                am.setAlarmClock(new AlarmManager.AlarmClockInfo(end, show), fire);
            } else {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, end, fire);
            }
        } catch (SecurityException e) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, end, fire);
        }
    }

    /** 상태가 바뀌면 상단 알림·위젯을 다시 그리고, 버튼으로 바꾼 거면 웹 화면에 알린다 */
    static void changed(Context c, boolean emit) {
        JSONObject s = load(c);
        if (s != null && s.optBoolean("ongoing", true)) WorkoutService.refresh(c);
        else {
            WorkoutService.stopIt(c);
            RestReceiver.nm(c).cancel(ID_LIVE);
        }
        SummaryWidget.refresh(c);
        if (emit) WorkoutPlugin.emit(c);
    }

    // ---------------- 상단 알림 내용 ----------------

    static Notification buildLive(Context c, JSONObject s) {
        ensureChannel(c);
        long now = System.currentTimeMillis();
        long end = s.optLong("end", 0);
        boolean resting = end > now;
        JSONArray plan = s.optJSONArray("plan");
        JSONObject it = plan != null && plan.length() > 0 ? plan.optJSONObject(0) : null;
        String next = it == null ? null : it.optString("label", "") + (it.optString("sub", "").isEmpty() ? "" : " · " + it.optString("sub"));
        android.os.Bundle ex = new android.os.Bundle();
        ex.putBoolean("android.requestPromotedOngoing", true);   // 안드로이드 16+: 상태 표시줄 칩(실시간 알림) 요청
        Notification.Builder b = new Notification.Builder(c, RestReceiver.CH_TIMER)
            .setSmallIcon(R.drawable.ic_stat_rest)
            .setColor(0xFF1A68DB)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setShowWhen(true)
            .setUsesChronometer(true)
            .setCategory(Notification.CATEGORY_STOPWATCH)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .addExtras(ex);
        // 알림이 몇 초 늦게 뜨지 않게 바로 보이기 (안드로이드 12+)
        if (Build.VERSION.SDK_INT >= 31) b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        if (resting) {
            int total = Math.max(1, s.optInt("total", 1));
            int left = (int) Math.ceil((end - now) / 1000.0);
            b.setWhen(end).setChronometerCountDown(true)
                .setContentTitle("휴식 중 · " + s.optString("title", "운동"))
                .setContentText(next != null ? "다음 · " + next : "남은 세트 없음")
                .setSubText("휴식 " + fmt(total))
                .setProgress(total, Math.max(0, total - left), false)
                .addAction(act("−15초", broadcast(c, A_MINUS)))
                .addAction(act("+15초", broadcast(c, A_PLUS)))
                .addAction(act("건너뛰기", broadcast(c, A_SKIP)));
        } else {
            b.setWhen(s.optLong("start", now)).setChronometerCountDown(false)
                .setContentTitle(next != null ? "다음 · " + it.optString("label", "") : s.optString("title", "운동 중"))
                .setContentText(next == null ? "남은 세트 없음 · 앱에서 마무리하세요"
                    : (it.optString("sub", "").isEmpty() ? "" : it.optString("sub") + " · ")
                        + (it.optInt("rest", 0) > 0 ? "끝나면 휴식 " + fmt(it.optInt("rest")) : "바로 다음 세트"))
                .setSubText("운동 중");
            if (it != null && it.optBoolean("ok", false)) b.addAction(act("세트 완료", broadcast(c, A_DONE)));
            else if (it != null) b.setContentText("무게·횟수를 앱에서 입력해 주세요");
        }
        PendingIntent open = openApp(c, "exerciselog://resume", 7012);
        if (open != null) b.setContentIntent(open);
        return b.build();
    }

    static Notification.Action act(String label, PendingIntent pi) {
        return new Notification.Action.Builder(null, label, pi).build();
    }

    static String fmt(int sec) {
        if (sec < 60) return sec + "초";
        return (sec / 60) + ":" + String.format(java.util.Locale.ROOT, "%02d", sec % 60);
    }
}
