package io.github.pkj999.exerciselog;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import androidx.core.content.pm.ShortcutInfoCompat;
import androidx.core.content.pm.ShortcutManagerCompat;
import androidx.core.graphics.drawable.IconCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONObject;

/**
 * 홈 화면 위젯 내용과 앱 아이콘 길게 누르기 메뉴(바로가기)를 웹 화면에서 채운다.
 * update({recent:[시작 시각…], lastAt, lastName, goal, btn, url, days:'yyyymmdd:분:횟수,…', routines:[{id,name,last,n,next}], weekGoal, streak}) / shortcuts({items:[{id, label, url}]})
 */
@CapacitorPlugin(name = "Home")
public class HomePlugin extends Plugin {

    @PluginMethod
    public void update(PluginCall call) {
        Context c = getContext();
        StringBuilder recent = new StringBuilder();
        JSArray arr = call.getArray("recent");
        if (arr != null) {
            for (int i = 0; i < arr.length(); i++) {
                long t = arr.optLong(i, 0);
                if (t <= 0) continue;
                if (recent.length() > 0) recent.append(',');
                recent.append(t);
            }
        }
        SummaryWidget.prefs(c).edit()
            .putString("recent", recent.toString())
            .putLong("lastAt", call.getData().optLong("lastAt", 0))
            .putString("lastName", call.getString("lastName", ""))
            .putString("goal", call.getString("goal", ""))
            .putString("btn", call.getString("btn", "▶ 운동 시작"))
            .putString("url", call.getString("url", "exerciselog://open"))
            .putString("days", call.getString("days", ""))
            .putString("routines", call.getArray("routines") != null ? call.getArray("routines").toString() : "[]")
            .putInt("weekGoal", call.getInt("weekGoal", 0))
            .putInt("streak", call.getInt("streak", 0))
            .apply();
        SummaryWidget.refresh(c);
        call.resolve();
    }

    @PluginMethod
    public void shortcuts(PluginCall call) {
        Context c = getContext();
        JSArray arr = call.getArray("items");
        List<ShortcutInfoCompat> list = new ArrayList<>();
        int max = Math.min(ShortcutManagerCompat.getMaxShortcutCountPerActivity(c), 4);
        if (arr != null) {
            for (int i = 0; i < arr.length() && list.size() < max; i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o == null) continue;
                String label = o.optString("label", "");
                if (label.isEmpty()) continue;
                Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(o.optString("url", "exerciselog://open")))
                    .setClass(c, MainActivity.class);
                list.add(new ShortcutInfoCompat.Builder(c, o.optString("id", "s" + i))
                    .setShortLabel(label)
                    .setLongLabel(o.optString("long", label))
                    .setIcon(IconCompat.createWithResource(c, R.mipmap.ic_launcher))
                    .setIntent(intent)
                    .setRank(i)
                    .build());
            }
        }
        try {
            ShortcutManagerCompat.setDynamicShortcuts(c, list);
        } catch (Exception e) {
            // 런처가 지원하지 않으면 넘어간다
        }
        call.resolve();
    }
}
