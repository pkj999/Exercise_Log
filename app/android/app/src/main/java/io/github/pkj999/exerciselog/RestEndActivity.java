package io.github.pkj999.exerciselog;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * 잠금화면에서 휴식이 끝나면 화면을 켜고 크게 띄우는 화면 (ver.36~). 폰을 쓰는 중이면 안드로이드가 대신 위쪽 알림(배너)으로 보여준다.
 * [30초 더 쉬기] · [앱 열기] · [닫기] — 1분 뒤 저절로 닫힌다.
 */
public class RestEndActivity extends Activity {

    private final Handler h = new Handler(Looper.getMainLooper());

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        boolean dark = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        int bg = dark ? 0xFF16181C : 0xFFF3F4F7, fg = dark ? 0xFFF2F4F6 : 0xFF191F28, mute = dark ? 0xFF9EA7B3 : 0xFF5F6672;
        float dp = getResources().getDisplayMetrics().density;

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER);
        root.setBackgroundColor(bg);
        int pad = (int) (28 * dp);
        root.setPadding(pad, pad, pad, pad);

        TextView t = text(getString(R.string.app_name), 15, mute, false);
        TextView big = text("휴식 끝!", 44, fg, true);
        String next = getIntent().getStringExtra("next");
        TextView sub = text(next != null && !next.isEmpty() ? "다음 · " + next : "다음 세트를 시작하세요", 18, fg, false);
        sub.setPadding(0, (int) (10 * dp), 0, (int) (36 * dp));
        root.addView(t);
        root.addView(big);
        root.addView(sub);

        root.addView(button("30초 더 쉬기", 0xFF1A68DB, 0xFFFFFFFF, dp, v -> {
            WorkoutCore.act(this, WorkoutCore.A_MORE);
            finish();
        }));
        root.addView(button("앱 열기", dark ? 0xFF2C323B : 0xFFFFFFFF, fg, dp, v -> {
            AlarmPlayer.stop();
            RestReceiver.nm(this).cancel(WorkoutCore.ID_END);
            Intent i = new Intent(Intent.ACTION_VIEW, android.net.Uri.parse("exerciselog://resume")).setClass(this, MainActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            KeyguardManager km = (KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
            if (km != null && Build.VERSION.SDK_INT >= 26) km.requestDismissKeyguard(this, null);   // 잠금을 풀면 앱으로
            startActivity(i);
            finish();
        }));
        root.addView(button("닫기", bg, mute, dp, v -> {
            AlarmPlayer.stop();
            RestReceiver.nm(this).cancel(WorkoutCore.ID_END);
            finish();
        }));
        setContentView(root);
        h.postDelayed(this::finish, 60000);
    }

    private TextView text(String s, int sp, int color, boolean bold) {
        TextView v = new TextView(this);
        v.setText(s);
        v.setTextSize(sp);
        v.setTextColor(color);
        v.setGravity(Gravity.CENTER);
        if (bold) v.setTypeface(Typeface.DEFAULT_BOLD);
        return v;
    }

    private Button button(String s, int bg, int fg, float dp, android.view.View.OnClickListener on) {
        Button b = new Button(this);
        b.setText(s);
        b.setAllCaps(false);
        b.setTextSize(17);
        b.setTextColor(fg);
        b.setTypeface(Typeface.DEFAULT_BOLD);
        GradientDrawable d = new GradientDrawable();
        d.setColor(bg);
        d.setCornerRadius(16 * dp);
        b.setBackground(d);
        b.setStateListAnimator(null);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, (int) (56 * dp));
        lp.topMargin = (int) (10 * dp);
        b.setLayoutParams(lp);
        b.setOnClickListener(on);
        return b;
    }

    @Override
    protected void onDestroy() {
        h.removeCallbacksAndMessages(null);
        super.onDestroy();
    }
}
