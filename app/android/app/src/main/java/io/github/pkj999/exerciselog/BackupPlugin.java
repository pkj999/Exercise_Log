package io.github.pkj999.exerciselog;

import android.content.SharedPreferences;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * 자동 백업 예약. queue({owner, repo, branch, path, token, sha, id, content}) / cancel() / state()
 * state → {pending, doneId, doneSha, doneAt, error} — 앱이 다시 열리면 읽어서 "올라갔음"을 반영한다.
 */
@CapacitorPlugin(name = "Backup")
public class BackupPlugin extends Plugin {

    @PluginMethod
    public void queue(PluginCall call) {
        try {
            BackupJob.queue(getContext(), call.getString("owner", ""), call.getString("repo", ""),
                call.getString("branch", "main"), call.getString("path", "data/exercise-log.json"),
                call.getString("token", ""), call.getString("sha", ""), call.getString("id", ""),
                call.getString("content", ""));
            call.resolve();
        } catch (Exception e) {
            call.reject("백업 예약 실패: " + e.getMessage());
        }
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        BackupJob.cancel(getContext());
        call.resolve();
    }

    @PluginMethod
    public void state(PluginCall call) {
        SharedPreferences p = BackupJob.prefs(getContext());
        JSObject r = new JSObject();
        r.put("pending", p.getBoolean("pending", false));
        r.put("doneId", p.getString("doneId", ""));
        r.put("doneSha", p.getString("doneSha", ""));
        r.put("doneAt", p.getLong("doneAt", 0));
        r.put("error", p.getString("error", ""));
        call.resolve(r);
    }
}
