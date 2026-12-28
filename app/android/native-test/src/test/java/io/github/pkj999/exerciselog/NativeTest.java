package io.github.pkj999.exerciselog;

import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

import android.app.AlarmManager;
import android.app.Application;
import android.app.Notification;
import android.app.NotificationManager;
import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.MediaStore;
import java.io.File;
import java.lang.reflect.Method;
import java.nio.file.Files;
import java.util.*;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;

/** 폰 쪽 운동 상태(WorkoutCore)·재부팅 복구·폰 안 백업을 실제로 실행해 웹과의 약속을 확인 */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 35, manifest = Config.NONE)
public class NativeTest {
    Context c;
    long now;

    @Before
    public void setUp() {
        c = org.robolectric.RuntimeEnvironment.getApplication();
        WorkoutCore.prefs(c).edit().clear().commit();
        now = System.currentTimeMillis();
        org.robolectric.shadows.ShadowAlarmManager.setCanScheduleExactAlarms(true);   // '알람 및 리마인더' 허용된 폰
        shadowOf(am()).getScheduledAlarms().clear();
    }

    /** 예약된 휴식 끝 알람 시각 (알람 시계 방식이든 정확한 알람이든), 없으면 -1 */
    long nextFire() {
        AlarmManager.AlarmClockInfo ac = am().getNextAlarmClock();
        if (ac != null) return ac.getTriggerTime();
        org.robolectric.shadows.ShadowAlarmManager.ScheduledAlarm a = shadowOf(am()).peekNextScheduledAlarm();
        return a != null ? a.getTriggerAtMs() : -1;
    }

    JSONObject plan(int bi, int si, int rest) throws Exception {
        return new JSONObject().put("bi", bi).put("si", si).put("label", "벤치 " + (si + 1)).put("sub", "60kg × 8").put("rest", rest).put("ok", true);
    }

    JSONObject upd(long start, long end, int seen, JSONObject... items) throws Exception {
        JSONArray p = new JSONArray();
        for (JSONObject i : items) p.put(i);
        return new JSONObject().put("start", start).put("title", "A").put("end", end).put("total", 90).put("plan", p).put("seen", seen).put("alarm", true).put("ongoing", true);
    }

    JSONObject st() { return WorkoutCore.load(c); }
    NotificationManager nm() { return (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE); }
    Notification endNote() { return shadowOf(nm()).getNotification(WorkoutCore.ID_END); }
    AlarmManager am() { return (AlarmManager) c.getSystemService(Context.ALARM_SERVICE); }

    @Test
    public void update_저장하고_휴식끝_알람시계를_건다() throws Exception {
        long end = now + 60000;
        WorkoutCore.update(c, upd(now - 1000, end, 0, plan(0, 1, 90)));
        assertEquals(end, st().getLong("end"));
        assertEquals(0, st().getInt("seq"));
        AlarmManager.AlarmClockInfo ac = am().getNextAlarmClock();
        assertNotNull("알람 시계 방식으로 예약돼야 함", ac);
        assertEquals(end, ac.getTriggerTime());
    }

    @Test
    public void 정확한알람_권한이_없어도_휴식끝_알람은_예약됨() throws Exception {
        org.robolectric.shadows.ShadowAlarmManager.setCanScheduleExactAlarms(false);
        long end = now + 60000;
        WorkoutCore.update(c, upd(now, end, 0));
        assertNull(am().getNextAlarmClock());
        assertEquals(end, nextFire());
    }

    @Test
    public void 세트완료_버튼_큐에남기고_seq올리고_웹의_옛update는_덮어쓰지않음() throws Exception {
        long start = now - 1000;
        WorkoutCore.update(c, upd(start, 0, 0, plan(0, 1, 90), plan(0, 2, 120)));
        WorkoutCore.act(c, WorkoutCore.A_DONE);
        JSONObject s = st();
        assertEquals(1, s.getInt("seq"));
        assertEquals(1, s.getJSONArray("plan").length());
        long end1 = s.getLong("end");
        assertTrue(end1 > now + 85000 && end1 <= System.currentTimeMillis() + 90000);
        JSONArray q = WorkoutCore.queue(c);
        assertEquals(1, q.length());
        assertEquals("done", q.getJSONObject(0).getString("t"));
        assertEquals(1, q.getJSONObject(0).getInt("si"));
        // 웹이 아직 seq 1을 못 본 상태(seen 0)에서 보낸 update — 휴식·목록 유지
        WorkoutCore.update(c, upd(start, 0, 0, plan(0, 1, 90), plan(0, 2, 120)));
        assertEquals(end1, st().getLong("end"));
        assertEquals(1, st().getJSONArray("plan").length());
        // 큐를 읽어 가면(consume) 비워지고, seen 1 이후의 update는 반영
        JSONObject r = WorkoutCore.state(c, true);
        assertEquals(1, r.getJSONArray("q").length());
        assertEquals(0, WorkoutCore.queue(c).length());
        WorkoutCore.update(c, upd(start, 0, 1, plan(0, 3, 60)));
        assertEquals(0, st().getLong("end"));
        assertEquals(3, st().getJSONArray("plan").getJSONObject(0).getInt("si"));
    }

    @Test
    public void 준비안된_세트는_완료되지않음() throws Exception {
        JSONObject p = plan(0, 1, 90).put("ok", false);
        WorkoutCore.update(c, upd(now, 0, 0, p));
        WorkoutCore.act(c, WorkoutCore.A_DONE);
        assertEquals(0, st().getInt("seq"));
        assertEquals(0, WorkoutCore.queue(c).length());
    }

    @Test
    public void 플러스마이너스_건너뛰기_더쉬기() throws Exception {
        long start = now, end = now + 60000;
        WorkoutCore.update(c, upd(start, end, 0));
        WorkoutCore.act(c, WorkoutCore.A_PLUS);
        assertEquals(end + 15000, st().getLong("end"));
        assertEquals(105, st().getInt("total"));
        WorkoutCore.act(c, WorkoutCore.A_MINUS);
        WorkoutCore.act(c, WorkoutCore.A_MINUS);
        assertEquals(end - 15000, st().getLong("end"));
        assertEquals(end - 15000, nextFire());
        WorkoutCore.act(c, WorkoutCore.A_SKIP);
        assertEquals(0, st().getLong("end"));
        assertEquals("건너뛰면 알람도 지워져야 함", -1, nextFire());
        int seq = st().getInt("seq");
        WorkoutCore.act(c, WorkoutCore.A_PLUS);   // 쉬는 중 아님 → 아무 일 없음
        assertEquals(seq, st().getInt("seq"));
        WorkoutCore.act(c, WorkoutCore.A_MORE);   // 쉬는 중 아님 → 30초
        long e2 = st().getLong("end");
        assertTrue(e2 > now + 25000 && e2 <= System.currentTimeMillis() + 30000);
        assertEquals(30, st().getInt("total"));
        WorkoutCore.act(c, WorkoutCore.A_MORE);   // 쉬는 중엔 무시
        assertEquals(e2, st().getLong("end"));
    }

    @Test
    public void 마이너스로_끝에_닿으면_휴식끝() throws Exception {
        WorkoutCore.update(c, upd(now, now + 10000, 0));
        WorkoutCore.act(c, WorkoutCore.A_MINUS);
        assertEquals(0, st().getLong("end"));
    }

    @Test
    public void 휴식끝_한번만_울리고_같은끝시각_재전송은_무시() throws Exception {
        long start = now;
        WorkoutCore.update(c, upd(start, now + 60000, 0, plan(0, 2, 90)));
        // 끝 시각이 됐다고 치고(상태를 직접 당김) — 서비스 타이머와 알람 시계가 둘 다 불러도 한 번
        // 1.5초 안쪽이면 울릴 때 — 끝 시각을 아직 미래로 두어, 웹이 같은 끝 시각을 다시 보내는 경우까지 확인
        JSONObject s = st(); long end = System.currentTimeMillis() + 1400; s.put("end", end); WorkoutCore.store(c, s);
        WorkoutCore.fire(c);
        Notification n = endNote();
        assertNotNull("휴식 끝 알림", n);
        assertEquals("휴식 끝!", n.extras.getString(Notification.EXTRA_TITLE));
        assertTrue(n.extras.getCharSequence(Notification.EXTRA_TEXT).toString().contains("벤치 3"));
        assertNotNull("잠금화면 큰 화면", n.fullScreenIntent);
        assertEquals(0, st().getLong("end"));
        assertEquals(end, st().getLong("firedEnd"));
        nm().cancel(WorkoutCore.ID_END);
        WorkoutCore.fire(c);
        assertNull("두 번째로 부르면 다시 울리면 안 됨", endNote());
        // 웹이 늦게 같은 end를 다시 보내도(seen 최신) 되살아나지 않음 — 이미 지난 시각이면 0
        WorkoutCore.update(c, upd(start, end, 0, plan(0, 2, 90)));
        assertEquals(0, st().getLong("end"));
    }

    @Test
    public void 아직_안끝났으면_울리지않음() throws Exception {
        WorkoutCore.update(c, upd(now, now + 60000, 0));
        WorkoutCore.fire(c);
        assertNull(endNote());
        assertTrue(st().getLong("end") > 0);
    }

    @Test
    public void 잠금화면_큰화면_끄면_fullScreen없음_알람끄면_알림없음() throws Exception {
        JSONObject u = upd(now, now + 60000, 0).put("full", false);
        WorkoutCore.update(c, u);
        JSONObject s = st(); s.put("end", now); WorkoutCore.store(c, s);
        WorkoutCore.fire(c);
        assertNotNull(endNote());
        assertNull(endNote().fullScreenIntent);
        nm().cancelAll();
        WorkoutCore.update(c, upd(now + 5, now + 60000, 0).put("alarm", false));
        assertEquals("알람 끔이면 예약 안 함", -1, nextFire());
        s = st(); s.put("end", now); WorkoutCore.store(c, s);
        WorkoutCore.fire(c);
        assertNull(endNote());
    }

    @Test
    public void 다른운동이_시작되면_큐를_버리고_stop은_모두_지움() throws Exception {
        WorkoutCore.update(c, upd(now, 0, 0, plan(0, 1, 90)));
        WorkoutCore.act(c, WorkoutCore.A_DONE);
        assertEquals(1, WorkoutCore.queue(c).length());
        WorkoutCore.update(c, upd(now + 99, 0, 0, plan(0, 1, 90)));
        assertEquals(0, WorkoutCore.queue(c).length());
        assertEquals(0, st().getInt("seq"));
        WorkoutCore.update(c, upd(now + 99, now + 60000, 0));
        WorkoutCore.stop(c);
        assertNull(st());
        assertFalse(WorkoutCore.state(c, false).getBoolean("on"));
        assertEquals(-1, nextFire());
    }

    @Test
    public void 알람시험은_위젯을_운동중으로_바꾸지않음() throws Exception {
        WorkoutCore.update(c, upd(now, now + 5000, 0).put("test", true));
        assertNotNull(st());
        assertNull(WorkoutCore.live(c));
    }

    @Test
    public void 재부팅되면_알람을_다시_건다_오래된운동은_빼고() throws Exception {
        long end = now + 120000;
        WorkoutCore.update(c, upd(now - 60000, end, 0));
        WorkoutCore.cancelAlarm(c);   // 재부팅으로 알람이 모두 지워진 상황
        assertEquals(-1, nextFire());
        new BootReceiver().onReceive(c, new Intent(Intent.ACTION_BOOT_COMPLETED));
        assertEquals("재부팅 후 휴식 알람 복구", end, nextFire());
        // 13시간 전에 시작한 운동은 되살리지 않음
        WorkoutCore.stop(c);
        WorkoutCore.update(c, upd(now - 13 * 3600000L, end, 0));
        WorkoutCore.cancelAlarm(c);
        new BootReceiver().onReceive(c, new Intent(Intent.ACTION_MY_PACKAGE_REPLACED));
        assertEquals(-1, nextFire());
        // 다른 방송은 무시
        new BootReceiver().onReceive(c, new Intent("x.y"));
    }

    // ---------- 폰 안 백업 ----------

    static String call(String m, Object... a) throws Exception {
        Method mm = LocalBackupPlugin.class.getDeclaredMethod(m, Context.class, String.class, String.class, int.class);
        mm.setAccessible(true);
        return (String) mm.invoke(null, a);
    }

    @Test
    @Config(sdk = 28)
    public void 안드로이드9이하_하루하나_최근14개만() throws Exception {
        for (int d = 1; d <= 20; d++) call("saveLegacy", c, "운동일지-백업-2026-12-" + String.format("%02d", d) + ".json", "{\"d\":" + d + "}", 14);
        call("saveLegacy", c, "운동일지-백업-2026-12-20.json", "{\"d\":\"again\"}", 14);   // 같은 날 다시 → 덮어씀
        File dir = new File(c.getExternalFilesDir(android.os.Environment.DIRECTORY_DOWNLOADS), "운동일지");
        String[] left = dir.list(); Arrays.sort(left);
        assertEquals(14, left.length);
        assertEquals("운동일지-백업-2026-12-07.json", left[0]);
        assertEquals("{\"d\":\"again\"}", new String(Files.readAllBytes(new File(dir, "운동일지-백업-2026-12-20.json").toPath()), "UTF-8"));
    }

    /** 다운로드 폴더(MediaStore) 흉내 — 이름·경로·내용을 메모리에 */
    public static class FakeMedia extends ContentProvider {
        static final Map<Long, String[]> rows = new TreeMap<>();   // id → [name, relPath]
        static final Map<Long, File> files = new HashMap<>();
        static long seq = 0;
        @Override public boolean onCreate() { return true; }
        @Override public Cursor query(Uri u, String[] p, String sel, String[] args, String so) {
            MatrixCursor mc = new MatrixCursor(new String[] { MediaStore.MediaColumns._ID, MediaStore.MediaColumns.DISPLAY_NAME });
            for (Map.Entry<Long, String[]> e : rows.entrySet()) if (args == null || e.getValue()[1].equals(args[0])) mc.addRow(new Object[] { e.getKey(), e.getValue()[0] });
            return mc;
        }
        @Override public Uri insert(Uri u, ContentValues v) {
            long id = ++seq;
            rows.put(id, new String[] { v.getAsString(MediaStore.MediaColumns.DISPLAY_NAME), v.getAsString(MediaStore.MediaColumns.RELATIVE_PATH) });
            return Uri.withAppendedPath(u, String.valueOf(id));
        }
        @Override public int delete(Uri u, String s, String[] a) { long id = Long.parseLong(u.getLastPathSegment()); files.remove(id); return rows.remove(id) != null ? 1 : 0; }
        @Override public int update(Uri u, ContentValues v, String s, String[] a) { return 0; }
        @Override public String getType(Uri u) { return "application/json"; }
        @Override public ParcelFileDescriptor openFile(Uri u, String mode) {
            try {
                long id = Long.parseLong(u.getLastPathSegment());
                File f = files.get(id);
                if (f == null) { f = File.createTempFile("media", ".json"); files.put(id, f); }
                return ParcelFileDescriptor.open(f, ParcelFileDescriptor.parseMode(mode));
            } catch (Exception e) { throw new RuntimeException(e); }
        }
    }

    @Test
    public void 안드로이드10이상_다운로드폴더에_하루하나_최근14개만_남의파일은_안건드림() throws Exception {
        FakeMedia.rows.clear(); FakeMedia.files.clear();
        Robolectric.setupContentProvider(FakeMedia.class, "media");
        String rel = android.os.Environment.DIRECTORY_DOWNLOADS + "/운동일지/";
        FakeMedia.rows.put(900L, new String[] { "내 메모.txt", rel });   // 사용자가 넣어 둔 다른 파일
        FakeMedia.rows.put(901L, new String[] { "운동일지-백업-2026-01-01.json", "Download/" });   // 다른 폴더
        for (int d = 1; d <= 20; d++) {
            String where = call("saveMediaStore", c, "운동일지-백업-2026-12-" + String.format("%02d", d) + ".json", "{\"d\":" + d + "}", 14);
            assertEquals("다운로드/운동일지", where);
        }
        call("saveMediaStore", c, "운동일지-백업-2026-12-20.json", "{\"d\":\"again\"}", 14);
        List<String> mine = new ArrayList<>();
        for (String[] r : FakeMedia.rows.values()) if (r[1].equals(rel) && r[0].startsWith("운동일지-백업-")) mine.add(r[0]);
        Collections.sort(mine);
        assertEquals(14, mine.size());
        assertEquals("운동일지-백업-2026-12-07.json", mine.get(0));
        assertTrue("다른 파일은 그대로", FakeMedia.rows.containsKey(900L) && FakeMedia.rows.containsKey(901L));
        long id20 = -1;
        for (Map.Entry<Long, String[]> e : FakeMedia.rows.entrySet()) if (e.getValue()[0].endsWith("12-20.json")) id20 = e.getKey();
        assertEquals("같은 날은 덮어씀(wt) — 내용이 섞이지 않아야", "{\"d\":\"again\"}", new String(Files.readAllBytes(FakeMedia.files.get(id20).toPath()), "UTF-8"));
    }

    // ---- 휴식 끝 소리: 벨소리 모드(소리/진동/무음) × 소리 종류별로 실제로 소리·진동이 나는지 ----
    String ring(int mode, String kind) throws Exception {
        android.media.AudioManager au = (android.media.AudioManager) c.getSystemService(Context.AUDIO_SERVICE);
        au.setRingerMode(mode);
        RestReceiver.prefs(c).edit().putString("soundKind", kind).commit();
        android.net.Uri u = RestReceiver.soundUri(c);
        if (u != null) org.robolectric.shadows.ShadowMediaPlayer.addMediaInfo(
            org.robolectric.shadows.util.DataSource.toDataSource(c, u), new org.robolectric.shadows.ShadowMediaPlayer.MediaInfo(4000, 0));
        AlarmPlayer.play(c, false);
        java.lang.reflect.Field f = AlarmPlayer.class.getDeclaredField("player"); f.setAccessible(true);
        boolean snd = f.get(null) != null;
        android.os.Vibrator v = (android.os.Vibrator) c.getSystemService(Context.VIBRATOR_SERVICE);
        boolean buzz = shadowOf(v).isVibrating();
        AlarmPlayer.stop();
        return (snd ? "소리" : "-") + "/" + (buzz ? "진동" : "-");
    }

    @Test
    public void restEndSoundByRingerMode() throws Exception {
        int N = android.media.AudioManager.RINGER_MODE_NORMAL, V = android.media.AudioManager.RINGER_MODE_VIBRATE, S = android.media.AudioManager.RINGER_MODE_SILENT;
        assertEquals("소리 모드 · 기본 알림음", "소리/진동", ring(N, "default"));
        assertEquals("진동 모드 · 기본 알림음 → 소리 안 남", "-/진동", ring(V, "default"));
        assertEquals("무음 모드 · 기본 알림음 → 아무것도 안 남", "-/-", ring(S, "default"));
        assertEquals("진동 모드 · 알람음 → 울림", "소리/진동", ring(V, "alarm"));
        assertEquals("무음 모드 · 알람음 → 울림", "소리/진동", ring(S, "alarm"));
        assertEquals("진동만", "-/진동", ring(N, "vibrate"));
    }

    @Test
    public void restEndViaAlarmClockWithoutService() throws Exception {
        // 서비스 없이(앱이 꺼져 있거나 서비스가 죽음) 알람 시계만으로 휴식 끝 — 수신기가 받으면 소리·알림이 나야 함
        long end = now + 1000;   // 곧 끝나는 휴식 (fire는 끝 1.5초 전부터 받아 준다)
        WorkoutCore.update(c, upd(now - 60000, end, 0, plan(0, 1, 90)));
        assertEquals(end, nextFire());
        android.media.AudioManager au = (android.media.AudioManager) c.getSystemService(Context.AUDIO_SERVICE);
        au.setRingerMode(android.media.AudioManager.RINGER_MODE_VIBRATE);
        RestReceiver.prefs(c).edit().putString("soundKind", "alarm").commit();
        org.robolectric.shadows.ShadowMediaPlayer.addMediaInfo(
            org.robolectric.shadows.util.DataSource.toDataSource(c, RestReceiver.soundUri(c)), new org.robolectric.shadows.ShadowMediaPlayer.MediaInfo(4000, 0));
        Intent fire = new Intent(c, WorkoutReceiver.class).setAction(WorkoutCore.A_FIRE);   // 알람 시계가 보내는 것과 같은 방송
        WorkoutCore.act(c, WorkoutCore.A_FIRE);   // 수신기가 하는 일 (goAsync는 실제 방송에서만 되므로 그 안의 처리만)
        java.lang.reflect.Field f = AlarmPlayer.class.getDeclaredField("player"); f.setAccessible(true);
        assertNotNull("알람 시계로 깨어나 소리가 나야 함", f.get(null));
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        boolean shown = false;
        for (Notification n : shadowOf(nm).getAllNotifications()) if ("휴식 끝!".equals(n.extras.getString(Notification.EXTRA_TITLE))) shown = true;
        assertTrue("휴식 끝 알림", shown);
        AlarmPlayer.stop();
    }
}
