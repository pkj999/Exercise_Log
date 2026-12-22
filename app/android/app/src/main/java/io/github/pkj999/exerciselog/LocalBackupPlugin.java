package io.github.pkj999.exerciselog;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * 폰 안 자동 백업 (ver.37~): 다운로드/운동일지 폴더에 하루 하나씩 백업 파일을 남기고, 최근 keep개만 둔다.
 * save({name, content, keep}) → {ok, where} · 같은 이름이면 덮어쓴다. 설정 → 백업 불러오기로 그대로 읽을 수 있는 파일.
 * 안드로이드 10+는 MediaStore(권한 필요 없음, 이 앱이 만든 파일만 보고 지운다), 9 이하는 앱 전용 폴더.
 */
@CapacitorPlugin(name = "LocalBackup")
public class LocalBackupPlugin extends Plugin {

    static final String DIR = "운동일지";
    static final String PREFIX = "운동일지-백업-";

    @PluginMethod
    public void save(PluginCall call) {
        String name = call.getString("name", "");
        String content = call.getString("content", "");
        int keep = Math.max(1, call.getInt("keep", 14));
        if (!name.startsWith(PREFIX) || !name.endsWith(".json") || name.contains("/") || content.isEmpty()) {
            call.reject("잘못된 백업 파일");
            return;
        }
        // 파일 쓰기는 플러그인 스레드에서 (화면을 막지 않게)
        Context c = getContext();
        try {
            String where = Build.VERSION.SDK_INT >= 29 ? saveMediaStore(c, name, content, keep) : saveLegacy(c, name, content, keep);
            JSObject r = new JSObject();
            r.put("ok", true);
            r.put("where", where);
            call.resolve(r);
        } catch (Exception e) {
            call.reject("백업 파일을 쓰지 못했어요: " + e.getMessage());
        }
    }

    private static String saveMediaStore(Context c, String name, String content, int keep) throws Exception {
        ContentResolver cr = c.getContentResolver();
        Uri col = MediaStore.Downloads.EXTERNAL_CONTENT_URI;
        String rel = Environment.DIRECTORY_DOWNLOADS + "/" + DIR + "/";
        Uri uri = null;
        List<String[]> mine = new ArrayList<>();   // [이름, uri]
        try (Cursor q = cr.query(col, new String[] { MediaStore.MediaColumns._ID, MediaStore.MediaColumns.DISPLAY_NAME },
            MediaStore.MediaColumns.RELATIVE_PATH + "=?", new String[] { rel }, null)) {
            if (q != null) {
                while (q.moveToNext()) {
                    String n = q.getString(1);
                    Uri u = Uri.withAppendedPath(col, String.valueOf(q.getLong(0)));
                    if (name.equals(n)) uri = u;
                    else if (n != null && n.startsWith(PREFIX)) mine.add(new String[] { n, u.toString() });
                }
            }
        }
        if (uri == null) {
            ContentValues v = new ContentValues();
            v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
            v.put(MediaStore.MediaColumns.MIME_TYPE, "application/json");
            v.put(MediaStore.MediaColumns.RELATIVE_PATH, rel);
            uri = cr.insert(col, v);
            if (uri == null) throw new Exception("insert");
        }
        try (OutputStream os = cr.openOutputStream(uri, "wt")) {
            if (os == null) throw new Exception("open");
            os.write(content.getBytes(StandardCharsets.UTF_8));
        }
        // 오래된 것부터 지워 keep개만 (오늘 것 포함)
        Collections.sort(mine, (a, b) -> b[0].compareTo(a[0]));
        for (int i = keep - 1; i < mine.size(); i++) {
            try {
                cr.delete(Uri.parse(mine.get(i)[1]), null, null);
            } catch (Exception e) {
                // 사용자가 옮겼거나 지운 파일 — 무시
            }
        }
        return "다운로드/" + DIR;
    }

    private static String saveLegacy(Context c, String name, String content, int keep) throws Exception {
        File dir = new File(c.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), DIR);
        if (!dir.exists() && !dir.mkdirs()) throw new Exception("mkdir");
        try (FileOutputStream os = new FileOutputStream(new File(dir, name))) {
            os.write(content.getBytes(StandardCharsets.UTF_8));
        }
        List<String> mine = new ArrayList<>();
        String[] all = dir.list();
        if (all != null) for (String n : all) if (n.startsWith(PREFIX) && !n.equals(name)) mine.add(n);
        Collections.sort(mine, Collections.reverseOrder());
        for (int i = keep - 1; i < mine.size(); i++) new File(dir, mine.get(i)).delete();
        return dir.getAbsolutePath();
    }
}
