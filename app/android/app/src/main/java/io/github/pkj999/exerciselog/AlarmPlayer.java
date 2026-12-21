package io.github.pkj999.exerciselog;

import android.content.Context;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;

/**
 * 휴식 끝 소리·진동을 직접 낸다 (알림 채널 소리를 거치지 않아 제시각에 바로 울린다).
 * 소리 종류는 설정의 '알람 소리'(RestReceiver.soundKind)를 따른다.
 * - 한 번: 소리 약 4초 + 진동 두 번 · 끌 때까지: 최대 1분 되풀이 (알림을 누르거나 지우거나 앱으로 돌아오면 멈춤)
 * - 무음·진동 모드면 '알람음'이 아닌 소리는 내지 않는다 (진동 모드에서는 진동만)
 */
public class AlarmPlayer {

    private static MediaPlayer player;
    private static Vibrator vib;
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static final Runnable STOP = AlarmPlayer::stop;
    private static final long[] PATTERN = { 0, 350, 180, 350 };

    static synchronized void play(Context c, boolean insist) {
        stop();
        Context app = c.getApplicationContext();
        String kind = RestReceiver.soundKind(app);
        AudioManager am = (AudioManager) app.getSystemService(Context.AUDIO_SERVICE);
        int mode = am != null ? am.getRingerMode() : AudioManager.RINGER_MODE_NORMAL;
        boolean sound = !"vibrate".equals(kind) && ("alarm".equals(kind) || mode == AudioManager.RINGER_MODE_NORMAL);
        boolean buzz = "alarm".equals(kind) || mode != AudioManager.RINGER_MODE_SILENT;
        if (buzz) {
            vib = (Vibrator) app.getSystemService(Context.VIBRATOR_SERVICE);
            if (vib != null) {
                try {
                    if (insist) vib.vibrate(VibrationEffect.createWaveform(new long[] { 0, 350, 180, 350, 1200 }, 0));
                    else vib.vibrate(VibrationEffect.createWaveform(PATTERN, -1));
                } catch (Exception e) {
                    // 무시
                }
            }
        }
        if (sound) {
            Uri uri = RestReceiver.soundUri(app);
            if (uri != null) {
                try {
                    MediaPlayer mp = new MediaPlayer();
                    mp.setAudioAttributes(RestReceiver.soundAttrs(kind));
                    mp.setDataSource(app, uri);
                    mp.setLooping(insist);
                    mp.setOnCompletionListener(m -> {
                        if (!insist) release(m);
                    });
                    mp.setOnErrorListener((m, w, x) -> {
                        release(m);
                        return true;
                    });
                    mp.prepare();
                    mp.start();
                    player = mp;
                } catch (Exception e) {
                    player = null;
                }
            }
        }
        MAIN.postDelayed(STOP, insist ? 60000 : 4500);
    }

    private static synchronized void release(MediaPlayer m) {
        try {
            m.release();
        } catch (Exception e) {
            // 무시
        }
        if (player == m) player = null;
    }

    static synchronized void stop() {
        MAIN.removeCallbacks(STOP);
        if (player != null) {
            try {
                player.stop();
            } catch (Exception e) {
                // 무시
            }
            release(player);
        }
        if (vib != null) {
            try {
                vib.cancel();
            } catch (Exception e) {
                // 무시
            }
            vib = null;
        }
    }
}
