# 운동일지 (Exercise_Log)

## 작업 지침

- `index.html`을 수정해서 사용자에게 전달할 때는, 항상 아티팩트(Artifact)로 올려서 클로드 안에서
  앱 화면으로 바로 확인할 수 있는 링크를 줄 것. `SendUserFile`로 보내면 코드만 보여서 확인이
  안 되므로 그 방식은 쓰지 않는다. 경로만 말로 알려주고 끝내지도 말 것.
  - 기존 아티팩트 https://claude.ai/artifact/5tTpnSA65Tapb1a3PWGpfA 를 같은 링크로 갱신한다
    (새 대화에서는 `url`로 이 링크를 지정해서 올림 — 링크가 바뀌지 않게).
  - 올리는 파일은 `index.html`에서 `<!DOCTYPE>`·`<html>`·`<head>`·`<body>` 껍데기를 벗기고
    `<title>`·`<style>`·본문·`<script>`만 남긴 사본으로 만든다. 아티팩트에서 막히는 외부 글꼴
    (jsdelivr Pretendard)·manifest·아이콘 링크는 사본에서 뺀다. 원본 `index.html`은 그대로 둔다.
  - 아티팩트는 미리보기용이라 기록이 그 브라우저에만 저장되고 GitHub 동기화·백업 파일 저장은
    동작하지 않는다는 점을 전달할 때 함께 알려줄 것.
- `sw.js` 등 화면이 없는 파일은 아티팩트 대상이 아니므로 바뀐 내용을 말로 요약해 알려줄 것.
- `index.html`을 수정할 때마다, 사용자가 최신본인지 구분할 수 있도록 스크립트 상단([core] 섹션)의
  `APP_VERSION`(1씩 증가)과 `APP_BUILD_DATE`(그 수정이 반영된 날짜)를 갱신할 것
  (설정 탭 하단에 "운동일지 ver.N · YYYY-MM-DD" 형식으로 표시됨).
- `index.html`을 고친 뒤 커밋·머지하기 전에 반드시 `node tests/smoke.js`로 자동 점검을 돌려 전부 통과하는지
  확인할 것 (실패하면 고친 뒤 다시). 기능을 추가하거나 버그를 고치면 그 내용을 확인하는 항목도 `tests/smoke.js`에
  함께 추가한다. 저장소가 공개이므로 테스트에는 실제 기록을 넣지 말고 스크립트 안의 가상 기록(makeFixture)을 쓴다.
  실제 기록으로 화면만 보고 싶으면 `node tests/smoke.js --data 기록파일.json`, 화면 캡처는 `--shots`(tests/out/).
- 더 깊은 점검(큰 수정·동기화/백업/통계를 고친 뒤 권장):
  - `node tests/fuzz.js [횟수] [seed]` — 무작위 입력(이상한 파일 정리, 2~3대 기기 동시 수정 후 합치기, 백업 합치기). 같은 seed면 같은 입력.
    3대 이상 충돌에서 '지운 종목이 되살아나거나 옛 이름'은 알려진 한계라 실패가 아닌 참고로 센다.
  - `node tests/xval.js 기록.json` → `python3 -I tests/xval_check.py 기록.json Asia/Seoul tests/out/xval-app.json` —
    앱이 보여주는 통계(주별 부위 세트·볼륨, PR, 연속 주, 화면 숫자)를 앱 코드를 안 보고 규칙만으로 다시 계산해 대조. 결과는 tests/out(커밋 안 됨).
  - 시간대를 바꿔 smoke 돌리기: `SMOKE_TZ=America/Los_Angeles node tests/smoke.js` (서머타임 지역 — 날짜 계산은 86400000을 곱하지 말고 `addDays`·`dayIndex`).
  - 폰 쪽 자바 코드 실제 실행: `app/android/native-test/run.sh` (Robolectric, Maven Central만 필요). `app/` 자바를 고치면 함께 돌리고 항목도 추가.
- 미뤄 둔 일(사용자가 '할 일 목록에 두자'고 한 것)은 저장소 루트 `TODO.md`에 적고, 끝내면 지운다.
- 피드백/리뷰를 요청받으면 코드만 읽고 판단하지 말고, 헤드리스 브라우저로 실제 앱을
  켜서 모든 탭·버튼을 직접 조작해본 뒤 그 결과를 바탕으로 보고할 것.
- 리뷰 결과는 "버그", "디자인 통일성(버튼 배치·간격·색 사용 등이 탭마다 다른지)",
  "기능 제안" 세 가지로 구분해서 보고할 것. 요청에 범위가 특정되지 않았으면 세 가지를
  모두 점검한다.
- 작업을 마치면 사용자에게 따로 묻지 않고 PR을 만들어 `main`에 머지까지 할 것
  (사용자 요청: "앞으론 그냥 알아서 머지해줘"). 작업 브랜치에 커밋·푸시 → PR 생성 → 머지 순서.
- 안드로이드 앱(`app/`): Capacitor 껍데기 앱이 GitHub Pages의 웹앱(`https://pkj999.github.io/Exercise_Log/`)을
  그대로 불러온다. 그래서 `index.html`만 고친 경우는 APK를 다시 만들 필요가 없다(앱을 다시 열면 반영).
  - 폰 기능(휴식 알람·화면 켜두기·진동·백업 공유)은 `index.html`의 `isNative()`/`nat()`로 부른다. 브라우저에서는 아무것도 안 함.
    이 부분을 고치면 `tests/smoke.js`의 가짜 `window.Capacitor` 점검도 함께 고칠 것.
  - 휴식 끝 알람(알람 시계 방식)·상단 카운트다운·알림의 [+30초]/[건너뛰기]는 직접 만든 네이티브 코드
    (`app/android/.../RestReceiver.java`, `RestTimerPlugin.java`)가 맡는다. 웹 쪽은 `nat('RestTimer', ...)`로 부르고,
    예전 설치본(`natV2` false)이면 LocalNotifications 방식으로 대신 예약한다.
  - 휴식 끝 소리 고르기(`RestTimer.getSound/setSound/previewSound`, `natV3`)·홈 화면 위젯(`SummaryWidget`)·
    아이콘 길게 누르기 바로가기(`HomePlugin`, 주소 `exerciselog://start?r=루틴|resume|open`)·자동 백업(`BackupPlugin`/`BackupJob`:
    못 올린 변경을 sha가 맞을 때만 대신 PUT)도 네이티브 코드다. 웹 쪽 진입점은 `natHomeUpdate`·`natOpenUrl`·`natLeave`·`natBackupCheck`.
  - ver.35~(APK `RestTimer.state` v:4, `natV4`): 운동하는 동안은 `Workout` 플러그인(`WorkoutCore`·`WorkoutService` 포그라운드 서비스·
    `WorkoutReceiver`·`AlarmPlayer`)이 맡는다. 웹은 `natWorkoutSync()`(saveActive 때마다)로 `{start,title,end,total,plan,alarm,ongoing,seen}`을 넘기고,
    상단 알림·위젯의 [세트 완료]/[−15초]/[+15초]/[건너뛰기]/[30초 더 쉬기]는 폰이 바로 처리해 큐(q)와 seq에 남긴다 → 웹은 `natWorkoutApply`로 반영
    (`markSetDone` 공용). 웹이 seq를 보기 전(`seen < seq`)에 보낸 update는 휴식·세트 목록을 덮어쓰지 않는다. 휴식 끝 소리는 서비스 타이머(+wakelock)와
    알람 시계 중 먼저 온 쪽이 `AlarmPlayer`로 직접 낸다(채널 `rest_alert`는 소리 없음). 위젯은 `SummaryWidget`(이번 주/운동 중 리모컨)·
    `QuickStartWidget`·`CalendarWidget` 3종, 데이터는 `Home.update`의 `days`·`routines`·`weekGoal`·`streak`.
  - ver.36~(v:5, `natV5`): 휴식 끝 알림에 full-screen intent(`RestEndActivity`, 잠금화면에서 화면 켜고 [30초 더 쉬기]/[앱 열기]/[닫기]).
    웹 설정 '잠금화면에서 크게 띄우기'(폰에만 저장 `el-native-full`) → update의 `full`.
  - ver.37~(v:6, `natV6`): 폰 안 자동 백업 `LocalBackup.save`(다운로드/운동일지, 하루 하나·14개 보관, 앱을 나갈 때 `natLocalBackup`),
    재부팅·앱 업데이트 후 복구 `BootReceiver`. 새 APK 알림 `natCheckApk`: 기록 저장소 릴리스 제목의 "(빌드 N)"과 `App.getInfo().build`
    (= CI의 GITHUB_RUN_NUMBER)를 비교 — 빌드 워크플로의 릴리스 제목 형식을 바꾸면 이것도 고칠 것.
  - 로컬에서 자바 문법·타입 점검: Android SDK가 막혀 있어도 Robolectric `android-all` jar(Maven Central)와 Capacitor·AndroidX 가짜 클래스로
    `javac` 할 수 있다(AndroidX는 maven.google.com이 막혀 새 코드는 프레임워크 `Notification.Builder`를 씀). 최종 확인은 CI 빌드.
  - 주의: 휴식이 끝났을 때 웹 쪽에서 `RestTimer.stop`을 부르면 방금 울린 알람이 지워진다(앱 화면 코드는 화면이 꺼져도 돈다).
    끝난 알람은 사용자가 앱을 만지거나 돌아왔을 때 `natAck`로만 내린다. 앱의 '휴식 끝 폰 알림' 켜짐은 폰에만 저장(`restNotifyOn`).
  - 플러그인 추가·아이콘·권한 등 `app/` 자체를 바꾸면 APK를 다시 만들어야 한다. 빌드는 비공개 저장소
    `pkj999/2026_Exercise_Log_Data`의 Actions(`.github/workflows/android.yml`)가 하고, 결과는 그 저장소 Releases의
    `android`에 올라간다. 다시 빌드하려면 그 저장소의 `android/build-request.txt`를 바꿔서 푸시.
  - 서명 키(`android/release.keystore`)는 비공개 저장소에만 둔다. 공개 저장소에 절대 올리지 말 것.
  - Capacitor CLI는 Node 24 이상이 필요: `npx -y node@24 node_modules/@capacitor/cli/bin/capacitor sync android`.
