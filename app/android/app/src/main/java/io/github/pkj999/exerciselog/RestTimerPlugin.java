package io.github.pkj999.exerciselog;

import android.content.Context;
import android.content.SharedPreferences;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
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
        r.put("v", 2);
        r.put("end", p.getLong("end", 0));
        r.put("actAt", p.getLong("actAt", 0));
        r.put("actEnd", p.getLong("actEnd", 0));
        return r;
    }

    /** 알림 버튼을 눌렀을 때 앱이 떠 있으면 바로 알려 준다 */
    static void emit(Context c) {
        RestTimerPlugin pl = instance;
        if (pl != null) pl.notifyListeners("action", stateOf(c));
    }
}
