package io.github.pkj999.exerciselog;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import org.json.JSONObject;

/**
 * 폰을 다시 켰을 때·앱을 새로 설치(업데이트)했을 때 (ver.37~):
 * 알람(AlarmManager)은 이때 모두 지워지고, 위젯의 시계(Chronometer)는 부팅 시각 기준이라 틀어진다.
 * 진행 중인 운동이 있으면 상단 알림·휴식 끝 알람을 다시 걸고, 위젯은 모두 다시 그린다.
 */
public class BootReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context c, Intent intent) {
        String a = intent.getAction();
        if (!Intent.ACTION_BOOT_COMPLETED.equals(a) && !Intent.ACTION_MY_PACKAGE_REPLACED.equals(a)) return;
        try {
            JSONObject s = WorkoutCore.live(c);
            // 12시간 넘게 지난 운동은 깜빡 안 끝낸 것 — 알림을 되살리지 않는다 (앱을 열면 앱이 판단)
            if (s != null && System.currentTimeMillis() - s.optLong("start", 0) < 12 * 3600000L) {
                WorkoutCore.schedule(c, s);
                WorkoutCore.changed(c, false);
            } else {
                SummaryWidget.refresh(c);
            }
        } catch (Exception e) {
            // 복구 실패해도 앱을 열면 다시 맞춰진다
        }
    }
}
