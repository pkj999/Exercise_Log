package io.github.pkj999.exerciselog;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * 웹 화면(index.html)에서 부르는 휴식 타이머 플러그인. 실제 동작은 RestReceiver.
 * start({end, title, body, endBody, alarm}) / stop() / state({consume}) · 이벤트 'action'(알림 버튼을 눌렀을 때)
 */
@CapacitorPlugin(name = "RestTimer")
public class RestTimerPlugin extends Plugin {

    private static RestTimerPlugin instance;

    @Override
    public void load() {
        instance = this;
    }

    @PluginMethod
    public void start(PluginCall call) {
        Context c = getContext();
        // 시각(밀리초)은 큰 정수라 getDouble로 읽으면 0이 된다 — optLong으로 읽는다
        long end = call.getData().optLong("end", 0);
        if (end <= System.currentTimeMillis()) {
            RestReceiver.clear(c, false);
        } else {
            RestReceiver.schedule(c, end, call.getString("title", "휴식 중"), call.getString("body", ""),
                call.getString("endBody", "다음 세트를 시작하세요"), call.getBoolean("alarm", true));
        }
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        RestReceiver.clear(getContext(), true);
        call.resolve();
    }

    @PluginMethod
    public void state(PluginCall call) {
        JSObject r = stateOf(getContext());
        if (Boolean.TRUE.equals(call.getBoolean("consume", false))) {
            RestReceiver.prefs(getContext()).edit().remove("actAt").remove("actEnd").apply();
        }
        call.resolve(r);
    }

    static JSObject stateOf(Context c) {
        SharedPreferences p = RestReceiver.prefs(c);
        JSObject r = new JSObject();
        r.put("v", 6);   // 4: Workout 플러그인(운동 중 상단 알림·직접 울리는 휴식 끝) · 5: 잠금화면 휴식 끝 큰 화면 · 6: 폰 안 백업(LocalBackup)·재부팅 복구
        r.put("end", p.getLong("end", 0));
        r.put("actAt", p.getLong("actAt", 0));
        r.put("actEnd", p.getLong("actEnd", 0));
        return r;
    }

    // ---- 휴식 끝 소리 고르기 ----
    private static JSObject soundOf(Context c) {
        SharedPreferences p = RestReceiver.prefs(c);
        JSObject r = new JSObject();
        r.put("kind", RestReceiver.soundKind(c));
        r.put("insistent", p.getBoolean("insistent", false));
        r.put("title", p.getString("soundTitle", ""));
        return r;
    }

    @PluginMethod
    public void getSound(PluginCall call) {
        call.resolve(soundOf(getContext()));
    }

    /** setSound({kind?, insistent?}) — kind가 custom이면 폰의 소리 고르기 화면을 띄운다 */
    @PluginMethod
    public void setSound(PluginCall call) {
        Context c = getContext();
        SharedPreferences.Editor e = RestReceiver.prefs(c).edit();
        Boolean ins = call.getBoolean("insistent");
        if (ins != null) e.putBoolean("insistent", ins);
        String kind = call.getString("kind");
        if ("custom".equals(kind)) {
            e.apply();
            Intent i = new Intent(RingtoneManager.ACTION_RINGTONE_PICKER);
            i.putExtra(RingtoneManager.EXTRA_RINGTONE_TYPE, RingtoneManager.TYPE_ALL);
            i.putExtra(RingtoneManager.EXTRA_RINGTONE_TITLE, "휴식 끝 소리");
            i.putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_SILENT, false);
            i.putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_DEFAULT, true);
            String cur = RestReceiver.prefs(c).getString("soundUri", null);
            if (cur != null) i.putExtra(RingtoneManager.EXTRA_RINGTONE_EXISTING_URI, Uri.parse(cur));
            startActivityForResult(call, i, "pickResult");
            return;
        }
        if (kind != null) e.putString("soundKind", kind);
        e.apply();
        RestReceiver.ensureChannels(c);
        call.resolve(soundOf(c));
    }

    @SuppressWarnings("deprecation")
    @ActivityCallback
    private void pickResult(PluginCall call, ActivityResult result) {
        Context c = getContext();
        if (result.getResultCode() == Activity.RESULT_OK && result.getData() != null) {
            Uri uri = result.getData().getParcelableExtra(RingtoneManager.EXTRA_RINGTONE_PICKED_URI);
            if (uri != null) {
                String title = "";
                try {
                    Ringtone rt = RingtoneManager.getRingtone(c, uri);
                    if (rt != null) title = rt.getTitle(c);
                } catch (Exception ex) {
                    // 제목을 못 읽어도 소리는 쓴다
                }
                RestReceiver.prefs(c).edit().putString("soundKind", "custom").putString("soundUri", uri.toString())
                    .putString("soundTitle", title).apply();
                RestReceiver.ensureChannels(c);
            }
        }
        call.resolve(soundOf(c));
    }

    /** 지금 설정된 소리를 한 번 들려준다 (3초) */
    @PluginMethod
    public void previewSound(PluginCall call) {
        Context c = getContext();
        Uri uri = RestReceiver.soundUri(c);
        if (uri == null) {
            Vibrator v = (Vibrator) c.getSystemService(Context.VIBRATOR_SERVICE);
            if (v != null) v.vibrate(VibrationEffect.createWaveform(new long[] { 0, 300, 150, 300 }, -1));
            call.resolve();
            return;
        }
        try {
            final Ringtone rt = RingtoneManager.getRingtone(c, uri);
            if (rt != null) {
                rt.setAudioAttributes(RestReceiver.soundAttrs(RestReceiver.soundKind(c)));
                rt.play();
                new Handler(Looper.getMainLooper()).postDelayed(rt::stop, 3000);
            }
        } catch (Exception ex) {
            // 재생 실패는 무시
        }
        call.resolve();
    }

    /** 알림 버튼을 눌렀을 때 앱이 떠 있으면 바로 알려 준다 */
    static void emit(Context c) {
        RestTimerPlugin pl = instance;
        if (pl != null) pl.notifyListeners("action", stateOf(c));
    }
}
