package io.github.pkj999.exerciselog;

import android.app.Notification;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import org.json.JSONObject;

/**
 * 운동하는 동안 떠 있는 포그라운드 서비스 (ver.35~).
 * - 상단 알림: 휴식 중이면 카운트다운 + [−15초] [+15초] [건너뛰기], 아니면 운동 시간 + 다음 세트 + [세트 완료]
 * - 휴식 끝: 앱이 살아 있으므로 자체 타이머(+CPU 깨움)로 제시각에 직접 소리를 낸다. 알람 시계(AlarmManager)는 예비.
 *   예전에는 휴식 끝을 알림 채널 소리에 맡겨서 폰에 따라 1~수 초 늦게 울렸다.
 */
public class WorkoutService extends Service {

    private static WorkoutService instance;
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private PowerManager.WakeLock wake;
    private final Runnable fireRun = () -> {
        WorkoutCore.fire(this);
        releaseWake();
    };
    private final Runnable tick = this::render;

    static void refresh(Context c) {
        MAIN.post(() -> {
            if (instance != null) {
                instance.render();
                return;
            }
            Intent i = new Intent(c, WorkoutService.class);
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) c.startForegroundService(i);
                else c.startService(i);
            } catch (Exception e) {
                // 뒤에서는 서비스를 못 띄우는 경우가 있다 — 알림만이라도 올린다 (휴식 끝은 알람 시계가 맡음)
                JSONObject s = WorkoutCore.load(c);
                if (s != null) {
                    try {
                        RestReceiver.nm(c).notify(WorkoutCore.ID_LIVE, WorkoutCore.buildLive(c, s));
                    } catch (SecurityException ex) {
                        // 알림 권한 없음
                    }
                }
            }
        });
    }

    static void stopIt(Context c) {
        MAIN.post(() -> {
            if (instance != null) instance.finish();
        });
    }

    @Override
    public void onCreate() {
        super.onCreate();
        instance = this;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        render();
        return START_NOT_STICKY;
    }

    private void foreground(Notification n) {
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(WorkoutCore.ID_LIVE, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        } else {
            startForeground(WorkoutCore.ID_LIVE, n);
        }
    }

    void render() {
        MAIN.removeCallbacks(tick);
        MAIN.removeCallbacks(fireRun);
        JSONObject s = WorkoutCore.load(this);
        boolean show = s != null && s.optBoolean("ongoing", true);
        Notification n = WorkoutCore.buildLive(this, s != null ? s : new JSONObject());
        try {
            foreground(n);   // 멈추더라도 먼저 한 번은 불러야 한다 (startForegroundService 약속)
        } catch (Exception e) {
            // 권한·제한으로 못 띄우면 서비스 없이 진행 (알람 시계가 휴식 끝을 맡는다)
            finish();
            return;
        }
        if (!show) {
            finish();
            return;
        }
        long now = System.currentTimeMillis();
        long end = s.optLong("end", 0);
        if (end > now) {
            long left = end - now;
            if (s.optBoolean("alarm", true)) {
                holdWake(left + 5000);
                MAIN.postDelayed(fireRun, left);
            }
            MAIN.postDelayed(tick, Math.min(left + 300, 10000));   // 진행 막대를 10초마다 갱신, 끝나면 운동 모드로
        } else {
            releaseWake();
        }
    }

    private void holdWake(long ms) {
        try {
            if (wake == null) {
                PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                wake = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "exerciselog:rest");
                wake.setReferenceCounted(false);
            }
            wake.acquire(ms);
        } catch (Exception e) {
            // 깨움 실패해도 알람 시계가 예비로 울린다
        }
    }

    private void releaseWake() {
        try {
            if (wake != null && wake.isHeld()) wake.release();
        } catch (Exception e) {
            // 무시
        }
    }

    void finish() {
        MAIN.removeCallbacks(tick);
        MAIN.removeCallbacks(fireRun);
        releaseWake();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) stopForeground(STOP_FOREGROUND_REMOVE);
        else stopForeground(true);
        stopSelf();
    }

    @Override
    public void onDestroy() {
        MAIN.removeCallbacks(tick);
        MAIN.removeCallbacks(fireRun);
        releaseWake();
        if (instance == this) instance = null;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
