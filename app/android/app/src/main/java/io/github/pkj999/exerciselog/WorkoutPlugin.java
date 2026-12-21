package io.github.pkj999.exerciselog;

import android.content.Context;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * 웹 화면(index.html)에서 부르는 운동 중 플러그인 (ver.35~). 실제 동작은 WorkoutCore.
 * update({start, title, end, total, plan, alarm, ongoing, endBody, seen}) / stop() / ack() / state({consume})
 * 이벤트 'action': 상단 알림·위젯 버튼으로 세트 완료·휴식 조정을 했을 때
 */
@CapacitorPlugin(name = "Workout")
public class WorkoutPlugin extends Plugin {

    private static WorkoutPlugin instance;

    @Override
    public void load() {
        instance = this;
    }

    @PluginMethod
    public void update(PluginCall call) {
        WorkoutCore.update(getContext(), call.getData());
        call.resolve(toJS(WorkoutCore.state(getContext(), false)));
    }

    @PluginMethod
    public void stop(PluginCall call) {
        WorkoutCore.stop(getContext());
        call.resolve();
    }

    @PluginMethod
    public void ack(PluginCall call) {
        WorkoutCore.ack(getContext());
        call.resolve();
    }

    @PluginMethod
    public void state(PluginCall call) {
        call.resolve(toJS(WorkoutCore.state(getContext(), Boolean.TRUE.equals(call.getBoolean("consume", false)))));
    }

    static JSObject toJS(JSONObject o) {
        try {
            return new JSObject(o.toString());
        } catch (JSONException e) {
            return new JSObject();
        }
    }

    static void emit(Context c) {
        WorkoutPlugin pl = instance;
        if (pl != null) pl.notifyListeners("action", toJS(WorkoutCore.state(c, false)));
    }
}
