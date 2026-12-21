package io.github.pkj999.exerciselog;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Handler;
import android.os.Looper;

/** 운동 중 상단 알림·휴식 끝 알림·위젯의 버튼과 휴식 끝 알람(AlarmManager)을 받는다. 처리는 WorkoutCore. */
public class WorkoutReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context c, Intent intent) {
        String a = intent.getAction();
        if (a == null) return;
        WorkoutCore.act(c, a);
        if (WorkoutCore.A_FIRE.equals(a)) {
            // 서비스가 없던 경우에도 소리가 끝날 때까지 몇 초 더 살아 있게
            final PendingResult pr = goAsync();
            new Handler(Looper.getMainLooper()).postDelayed(pr::finish, 5000);
        }
    }
}
