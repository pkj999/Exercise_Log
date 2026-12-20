package io.github.pkj999.exerciselog;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

/**
 * 자동 백업: 앱에서 GitHub에 못 올린 변경(오프라인 등)을, 앱을 닫은 뒤라도 인터넷이 연결되면 대신 올린다.
 * 안전 장치: 앱이 마지막으로 알던 파일 버전(sha)을 함께 보내므로, 그 사이 다른 기기가 저장했으면 GitHub가
 * 거절(409/422)하고 여기서는 더 시도하지 않는다 — 합치기는 다음에 앱을 열 때 앱이 한다. 덮어쓰는 일은 없다.
 */
public class BackupJob extends JobService {

    static final int JOB_ID = 7100;
    static final String FILE = "backup_pending.json";

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("backup", Context.MODE_PRIVATE);
    }

    static void queue(Context c, String owner, String repo, String branch, String path, String token, String sha,
                      String id, String content) throws Exception {
        try (OutputStream o = new FileOutputStream(new File(c.getFilesDir(), FILE))) {
            o.write(content.getBytes(StandardCharsets.UTF_8));
        }
        prefs(c).edit().putString("owner", owner).putString("repo", repo).putString("branch", branch)
            .putString("path", path).putString("token", token).putString("sha", sha).putString("id", id)
            .putBoolean("pending", true).remove("error").apply();
        JobScheduler js = (JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        js.schedule(new JobInfo.Builder(JOB_ID, new ComponentName(c, BackupJob.class))
            .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
            .setBackoffCriteria(30000, JobInfo.BACKOFF_POLICY_EXPONENTIAL)
            .setPersisted(true)
            .build());
    }

    static void cancel(Context c) {
        JobScheduler js = (JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        js.cancel(JOB_ID);
        prefs(c).edit().putBoolean("pending", false).remove("token").apply();
        new File(c.getFilesDir(), FILE).delete();
    }

    @Override
    public boolean onStartJob(JobParameters params) {
        new Thread(() -> {
            boolean retry = false;
            try {
                retry = upload(getApplicationContext());
            } catch (Exception e) {
                retry = true;
            }
            jobFinished(params, retry);
        }).start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        return true;   // 도중에 끊기면 나중에 다시
    }

    /** @return 나중에 다시 시도해야 하면 true */
    static boolean upload(Context c) throws Exception {
        SharedPreferences p = prefs(c);
        if (!p.getBoolean("pending", false)) return false;
        File f = new File(c.getFilesDir(), FILE);
        if (!f.exists()) return false;
        byte[] bytes;
        try (InputStream in = new FileInputStream(f); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int r;
            while ((r = in.read(buf)) > 0) out.write(buf, 0, r);
            bytes = out.toByteArray();
        }
        JSONObject body = new JSONObject();
        body.put("message", "update exercise log (자동 백업)");
        body.put("content", Base64.encodeToString(bytes, Base64.NO_WRAP));
        body.put("branch", p.getString("branch", "main"));
        String sha = p.getString("sha", "");
        if (!sha.isEmpty()) body.put("sha", sha);
        URL url = new URL("https://api.github.com/repos/" + p.getString("owner", "") + "/" + p.getString("repo", "")
            + "/contents/" + p.getString("path", "data/exercise-log.json"));
        HttpURLConnection h = (HttpURLConnection) url.openConnection();
        h.setRequestMethod("PUT");
        h.setConnectTimeout(20000);
        h.setReadTimeout(30000);
        h.setDoOutput(true);
        h.setRequestProperty("Authorization", "Bearer " + p.getString("token", ""));
        h.setRequestProperty("Accept", "application/vnd.github+json");
        h.setRequestProperty("Content-Type", "application/json");
        try (OutputStream o = h.getOutputStream()) {
            o.write(body.toString().getBytes(StandardCharsets.UTF_8));
        }
        int code = h.getResponseCode();
        if (code == 200 || code == 201) {
            String resp;
            try (InputStream in = h.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                byte[] buf = new byte[8192];
                int r;
                while ((r = in.read(buf)) > 0) out.write(buf, 0, r);
                resp = out.toString("UTF-8");
            }
            String newSha = new JSONObject(resp).getJSONObject("content").getString("sha");
            p.edit().putBoolean("pending", false).putString("doneId", p.getString("id", ""))
                .putString("doneSha", newSha).putLong("doneAt", System.currentTimeMillis()).remove("token").apply();
            f.delete();
            return false;
        }
        if (code >= 500 || code == 429) return true;
        // 409/422(그 사이 다른 기기가 저장) · 401/403/404(토큰·저장소 문제): 더 시도하지 않고 앱에 맡긴다
        p.edit().putBoolean("pending", false).putString("error", String.valueOf(code)).remove("token").apply();
        f.delete();
        return false;
    }
}
