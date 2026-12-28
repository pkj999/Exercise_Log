#!/usr/bin/env node
/* =========================================================================
 * 운동일지 자동 점검 (스모크 테스트)
 *
 *   node tests/smoke.js            # 전체 점검
 *   node tests/smoke.js --shots    # 화면 캡처도 tests/out/에 저장
 *   node tests/smoke.js --data 기록.json   # 실제 기록 파일로 화면 점검만 (가상 기록 전용 항목은 건너뜀)
 *
 * index.html을 고친 뒤 머지하기 전에 돌린다. 하나라도 실패하면 종료 코드 1.
 * 필요한 것: Node + Playwright(chromium). 클로드 클라우드 환경에는 이미 설치돼 있다.
 *
 * - 저장소 폴더를 직접 띄우는 작은 웹 서버를 만들어 index.html을 연다 (python 서버 불필요).
 * - 저장소가 공개이므로 실제 기록은 쓰지 않고, 아래 makeFixture()가 만드는 가상 기록으로 시험한다.
 * - GitHub 동기화는 api.github.com 요청을 가로채는 가짜 서버로 시험한다 (실제 네트워크 안 씀).
 * - 판정에서 빼는 것: 외부 글꼴(jsdelivr) 로딩 실패 — 요청을 막아 둔다.
 * ========================================================================= */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(__dirname, 'out');
const args = process.argv.slice(2);
const SHOTS = args.includes('--shots');
const DATA_FILE = args.includes('--data') ? args[args.indexOf('--data') + 1] : null;
const DAY = 86400000;

// ---------- 결과 모으기 ----------
const results = [];
let page = null;
async function check(name, fn) {
  const t0 = Date.now();
  try {
    await fn();
    results.push({ name, ok: true, ms: Date.now() - t0 });
    console.log('  ✓ ' + name + ' (' + (Date.now() - t0) + 'ms)');
  } catch (e) {
    results.push({ name, ok: false, err: e.message });
    console.log('  ✗ ' + name + '\n      → ' + String(e.message).split('\n')[0]);
    if (page) {
      fs.mkdirSync(OUT, { recursive: true });
      await page.screenshot({ path: path.join(OUT, 'FAIL-' + name.replace(/[^\w가-힣]+/g, '_') + '.png') }).catch(() => {});
    }
  }
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }
function eq(a, b, msg) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(msg + ' — 기대 ' + JSON.stringify(b) + ', 실제 ' + JSON.stringify(a)); }
async function shot(p, name) {
  if (!SHOTS) return;
  fs.mkdirSync(OUT, { recursive: true });
  await p.screenshot({ path: path.join(OUT, name + '.png') });
}

// ---------- 정적 웹 서버 ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png' };
function startServer() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/') p = '/index.html';
      const f = path.join(ROOT, p);
      if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
      fs.createReadStream(f).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

// ---------- 가상 기록 ----------
// 다음 목표 제안 4종이 각각 한 번씩 나오도록 마지막 기록(헬스장 이동 후)을 정해 둔다:
//   벤치프레스 60kg × 12·12·12 (8~12회)  → up   : 62.5kg × 8회 (이 헬스장 본세트 간격 2.5kg)
//   사이드레터럴레이즈 10×15, 8×15 (12~15회) → fill : 모든 세트 10kg
//   스쿼트 100kg × 7·6 (8~10회)           → down : 100kg × 8회
//   풀업(맨몸) 8·7·6 (6~10회)             → reps : 맨몸 × 10회
function makeFixture(now) {
  const t = Date.UTC(2026, 0, 1);
  const ex = [
    { id: 'e1', name: '벤치프레스', muscle: '가슴', type: 'wr', u: t },
    { id: 'e2', name: '렛풀다운', muscle: '등', type: 'wr', u: t },
    { id: 'e3', name: '스쿼트', muscle: '하체', type: 'wr', u: t },
    { id: 'e4', name: '사이드레터럴레이즈', muscle: '어깨', type: 'wr', u: t },
    { id: 'e5', name: '풀업', muscle: '등', type: 'r', u: t },
    { id: 'e6', name: '원암 덤벨로우', muscle: '등', type: 'wr', uni: true, u: t },
    { id: 'e7', name: '플랭크', muscle: '코어', type: 't', u: t },
    { id: 'e8', name: '런닝머신', muscle: '유산소', type: 'dt', u: t },
    { id: 'e9', name: '바벨로우', muscle: '등', type: 'wr', u: t },            // 헬스장 이동 전에만 함 → '예전 헬스장에서만'
    { id: 'e10', name: '케이블크로스오버', muscle: '가슴', type: 'wr', u: t }   // 기록도 루틴도 없음 → '안 쓴 종목'
  ];
  const S = (w, r, tt) => ({ t: tt || 'n', w, r });
  const routines = [
    { id: 'rA', name: 'A · 상체', fav: true, u: t, exercises: [
      { exId: 'e1', note: '메인 · 8~12회', rest: 120, sets: [S(40, 10, 'w'), S(60, 10), S(60, 10), S(60, 10)] },
      { exId: 'e4', note: '12~15회', rest: null, sets: [S(8, 15), S(8, 15)] },
      { exId: 'e5', note: '6~10회', rest: null, sets: [{ t: 'n', r: 8 }, { t: 'n', r: 8 }, { t: 'n', r: 8 }] },
      { exId: 'e2', note: '', rest: null, ss: 's1', sets: [S(50, 10), S(50, 10)] },
      { exId: 'e6', note: '', rest: null, ss: 's1', sets: [S(20, 10), S(20, 10)] }
    ] },
    { id: 'rB', name: 'B · 하체', fav: false, u: t, exercises: [
      { exId: 'e3', note: '8~10회', rest: 150, sets: [S(60, 8, 'w'), S(100, 8), S(100, 8)] },
      { exId: 'e7', note: '', rest: 60, sets: [{ t: 'n', s: 60 }, { t: 'n', s: 60 }] },
      { exId: 'e8', note: '', rest: 0, sets: [{ t: 'n', d: 3, s: 1200 }] }
    ] },
    { id: 'rC', name: '옛 루틴', fav: false, u: t, exercises: [
      { exId: 'e2', note: '', rest: null, sets: [S(40, 12), S(40, 12)] }
    ] }
  ];
  const workouts = [];
  let n = 0;
  function wk(daysAgo, rid, blocks) {
    const start = now - daysAgo * DAY - 2 * 3600000;
    workouts.push({ id: 'w' + (++n), name: rid === 'rA' ? 'A · 상체' : 'B · 하체', routineId: rid, start, end: start + 60 * 60000, note: '', u: t, exercises: blocks });
  }
  const B = (exId, sets, extra) => Object.assign({ exId, note: '', rest: null, sets }, extra || {});
  // 헬스장 이동(28일 전) 이전: 예전 기구로 다른 무게
  for (let i = 0; i < 8; i++) {
    const d = 84 - i * 7;
    // 첫 기록에만 예전 헬스장 기구로 70kg × 5 — '횟수별 최고 기록'의 헬스장 구분 확인용 (지금 헬스장엔 5회 기록 없음)
    wk(d, 'rA', [B('e1', [S(40, 10, 'w'), S(50 + i, 10), S(50 + i, 9), S(50 + i, 8)].concat(i === 0 ? [S(70, 5, 'f')] : [])), B('e4', [S(6, 15), S(6, 14)]), B('e5', [{ t: 'n', r: 5 + (i % 3) }, { t: 'n', r: 5 }]),
      B('e2', [S(45, 10), S(45, 10)], { ss: 's1' }), B('e6', [S(18, 10), S(18, 10)], { ss: 's1' })]);
    wk(d - 3, 'rB', [B('e3', [S(60, 8, 'w'), S(90 + i, 8), S(90 + i, 8)]), B('e7', [{ t: 'n', s: 45 + i * 5 }]), B('e8', [{ t: 'n', d: 3, s: 1300 - i * 10 }]), B('e9', [S(50, 10), S(50, 10)])]);
  }
  // 이동 후
  wk(24, 'rA', [B('e1', [S(40, 10, 'w'), S(57.5, 10), S(57.5, 9), S(57.5, 8)]), B('e4', [S(8, 14), S(8, 13)]), B('e5', [{ t: 'n', r: 7 }, { t: 'n', r: 6 }])]);
  wk(21, 'rB', [B('e3', [S(60, 8, 'w'), S(100, 8), S(100, 7)]), B('e7', [{ t: 'n', s: 70 }])]);
  wk(14, 'rA', [B('e1', [S(40, 10, 'w'), S(60, 11), S(60, 10), S(60, 10)]), B('e4', [S(8, 15), S(8, 14)]), B('e5', [{ t: 'n', r: 8 }, { t: 'n', r: 6 }])]);
  wk(10, 'rB', [B('e3', [S(60, 8, 'w'), S(100, 8), S(100, 8)]), B('e7', [{ t: 'n', s: 75 }])]);
  wk(4, 'rA', [B('e1', [S(40, 10, 'w'), S(60, 12), S(60, 12), S(60, 12)], { note: '그립 넓게' }), B('e4', [S(10, 15), S(8, 15)]), B('e5', [{ t: 'n', r: 8 }, { t: 'n', r: 7 }, { t: 'n', r: 6, m: '마지막 세트 반동' }]),
    B('e2', [S(50, 10), S(50, 10)], { ss: 's1' }), B('e6', [S(20, 10), S(20, 10)], { ss: 's1' })]);
  wk(1, 'rB', [B('e3', [S(60, 8, 'w'), S(100, 7), S(100, 6)]), B('e7', [{ t: 'n', s: 80 }]), B('e8', [{ t: 'n', d: 3.2, s: 1200 }])]);
  const move = new Date(now - 28 * DAY);
  const pad = (x) => (x < 10 ? '0' : '') + x;
  return {
    v: 1, exercises: ex, routines, workouts, deleted: {},
    settings: { rest: 90, sound: false, vibrate: false, theme: 'auto', prefillPrev: true, restNotify: false, u: t,
      gymMoves: [move.getFullYear() + '-' + pad(move.getMonth() + 1) + '-' + pad(move.getDate())],
      setTargets: { '가슴': 10, '등': 12, '어깨': 10, '하체': 10, '팔': 8, '코어': 0, '유산소': 0, '전신': 0, '기타': 0 } }
  };
}
// 오래 쓴 경우(약 3년치) — 같은 기록을 과거로 복제
function makeBig(base) {
  const d = JSON.parse(JSON.stringify(base));
  const src = d.workouts.slice();
  for (let rep = 1; rep <= 18; rep++) src.forEach((w) => {
    const c = JSON.parse(JSON.stringify(w)); c.id = w.id + 'r' + rep; c.start -= rep * 100 * DAY; c.end -= rep * 100 * DAY; d.workouts.push(c);
  });
  return d;
}

// ---------- 가짜 GitHub ----------
// opts.delay: PUT 처리 지연(ms) / opts.failAfter: 이 횟수만큼 성공한 뒤 PUT은 네트워크 실패
async function fakeGitHub(ctx, initial, opts) {
  opts = opts || {};
  // versions: 커밋 기록 흉내 (최신이 뒤) — '예전 버전에서 되돌리기' 점검용
  const gh = { file: initial, sha: 's0', n: 0, puts: 0, ok: 0, versions: [{ sha: 's0', at: Date.now() - 3600000, file: initial }] };
  await ctx.route('https://api.github.com/**', async (r) => {
    const req = r.request();
    if (req.method() === 'GET') {
      const url = new URL(req.url());
      if (url.pathname.endsWith('/commits')) {
        const pg = Number(url.searchParams.get('page') || 1), per = Number(url.searchParams.get('per_page') || 30);
        const list = gh.versions.slice().reverse().slice((pg - 1) * per, pg * per)
          .map((v) => ({ sha: v.sha, commit: { committer: { date: new Date(v.at).toISOString() } } }));
        return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(list) });
      }
      if (!url.pathname.includes('/contents/')) return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
      const ref = url.searchParams.get('ref');
      const old = gh.versions.find((v) => v.sha === ref);
      if (old) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sha: old.sha, content: Buffer.from(old.file).toString('base64'), size: old.file.length }) });
      // 진짜 GitHub처럼: raw 요청이면 원문, 1MB 넘는 파일은 object 형식이면 content ""·encoding none, 기본 형식이면 403
      const acc = req.headers()['accept'] || '', size = Buffer.byteLength(gh.file);
      if (acc.includes('github.raw')) return r.fulfill({ status: 200, contentType: 'text/plain', body: gh.file });
      if (size > 1048576 || opts.bigFile) {
        gh.bigReads = (gh.bigReads || 0) + 1;
        if (!acc.includes('github.object')) return r.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ message: 'too_large' }) });
        return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sha: gh.sha, content: '', encoding: 'none', size }) });
      }
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sha: gh.sha, content: Buffer.from(gh.file).toString('base64'), encoding: 'base64', size }) });
    }
    gh.puts++;
    const body = JSON.parse(req.postData());
    if (body.sha !== gh.sha) return r.fulfill({ status: 409, contentType: 'application/json', body: '{}' });
    if (opts.delay) await new Promise((x) => setTimeout(x, opts.delay));
    if (opts.failAfter != null && gh.ok >= opts.failAfter) return r.abort('failed');
    gh.file = Buffer.from(body.content, 'base64').toString(); gh.sha = 's' + (++gh.n); gh.ok++;
    gh.versions.push({ sha: gh.sha, at: Date.now(), file: gh.file });
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ content: { sha: gh.sha } }) });
  });
  return gh;
}

// ---------- 공용 ----------
const pageErrors = [];
async function newPage(browser, data, opts) {
  opts = opts || {};
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ko-KR', timezoneId: opts.tz || process.env.SMOKE_TZ || 'Asia/Seoul', colorScheme: opts.dark ? 'dark' : 'light', hasTouch: true });
  ctx.setDefaultTimeout(8000);   // 실패할 때 30초씩 기다리지 않게
  await ctx.route(/jsdelivr/, (r) => r.abort());
  if (opts.github) await ctx.addInitScript(() => { localStorage.setItem('wt-github-cfg', JSON.stringify({ owner: 'o', repo: 'r', branch: 'main', token: 'x' })); });
  const gh = opts.github ? await fakeGitHub(ctx, JSON.stringify(data), opts.github) : null;
  const p = await ctx.newPage();
  if (opts.now) await p.clock.setFixedTime(opts.now);
  p.on('pageerror', (e) => pageErrors.push((opts.label || '') + ' ' + e.message));
  if (!opts.github) await p.addInitScript((d) => { if (!localStorage.getItem('exercise-log-v1')) localStorage.setItem('exercise-log-v1', d); }, JSON.stringify(data));
  await p.goto(BASE);
  await p.waitForFunction(() => document.querySelector('#view') && document.querySelector('#view').children.length > 0);
  await p.waitForTimeout(300);
  return { ctx, p, gh };
}
const tab = (p, t) => p.click('.tab-btn[data-tab="' + t + '"]').then(() => p.waitForTimeout(150));
const noOverflow = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
let BASE = '';

(async () => {
  const srv = await startServer();
  BASE = 'http://127.0.0.1:' + srv.address().port + '/';
  const browser = await chromium.launch();
  const now = Date.now();
  const fixture = DATA_FILE ? JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')) : makeFixture(now);
  const FIX = !DATA_FILE;   // 가상 기록 전용 항목을 돌릴지
  console.log('운동일지 자동 점검 — ' + (FIX ? '가상 기록' : DATA_FILE) + '\n');

  // ===== 화면 =====
  console.log('[화면]');
  for (const dark of [false, true]) {
    const label = dark ? '다크' : '라이트';
    const { ctx, p } = await newPage(browser, fixture, { dark, label });
    page = p;
    await check(label + ': 네 탭과 통계가 그려지고 가로로 넘치지 않음', async () => {
      for (const t of ['workout', 'history', 'exercises', 'settings']) {
        await tab(p, t);
        assert((await p.locator('#view').innerText()).trim().length > 20, t + ' 탭이 비어 있음');
        assert(await noOverflow(p), t + ' 탭이 가로로 넘침');
        await shot(p, label + '-' + t);
      }
      await tab(p, 'history');
      await p.click('[data-a="hist-view"][data-v="stats"]'); await p.waitForTimeout(150);
      assert(await p.locator('.stat-grid').count(), '통계 화면 요약 카드가 없음');
      assert(await noOverflow(p), '통계 화면이 가로로 넘침');
      await shot(p, label + '-stats');
      await p.click('[data-a="hist-view"][data-v="list"]'); await p.waitForTimeout(100);
    });
    if (!dark) {
      await check('루틴 카드의 슈퍼세트 표시(A·B)가 종목 이름 앞에 작게 붙음 (줄을 차지하지 않음)', async () => {
        await tab(p, 'workout');
        const tg = p.locator('.card.routine .wk-line .ss-tag').first();
        assert(await tg.count(), '슈퍼세트 표시가 없음');
        const b = await tg.boundingBox();
        assert(b.width < 40 && b.height <= 24, '슈퍼세트 표시 크기가 이상함: ' + Math.round(b.width) + '×' + Math.round(b.height));
      });
      await check('설정: 부위별 목표·헬스장 이동일은 접혀 있고, 펼친 채로 스테퍼를 눌러도 계속 펼쳐짐', async () => {
        await tab(p, 'settings');
        const f = p.locator('details[data-fold="targets"]');
        eq(await f.evaluate((d) => d.open), false, '처음엔 접혀 있어야 함');
        assert((await f.locator('summary').innerText()).includes('부위'), '접힌 제목에 요약이 없음');
        await f.locator('summary').click(); await p.waitForTimeout(150);
        const before = await p.evaluate(() => data.settings.setTargets['가슴']);
        await p.locator('[data-a="tg-inc"][data-m="가슴"]').click(); await p.waitForTimeout(200);
        eq(await p.evaluate(() => data.settings.setTargets['가슴']), before + 1, '목표 세트 늘리기');
        eq(await p.locator('details[data-fold="targets"]').evaluate((d) => d.open), true, '다시 그린 뒤 접혀 버림');
        await p.locator('[data-a="tg-dec"][data-m="가슴"]').click(); await p.waitForTimeout(200);
        await p.locator('details[data-fold="targets"] summary').click(); await p.waitForTimeout(150);
      });
      await check('통계: 진행 중인 주는 부족 대신 "남음"과 페이스 선, 지난 주는 "부족"', async () => {
        await tab(p, 'history');
        await p.click('[data-a="hist-view"][data-v="stats"]'); await p.waitForTimeout(200);
        const txt = await p.evaluate(() => { weekCursor = weekStart(Date.now()); return muscleSetsHtml(); });
        assert(!/세트 부족/.test(txt), '이번 주인데 부족으로 표시');
        const past = await p.evaluate(() => { const t = data.settings.setTargets; const o = Object.assign({}, t); MUSCLES.forEach((m) => { t[m] = 99; }); weekCursor = weekStart(Date.now()) - 7 * 86400000; const h = muscleSetsHtml(); data.settings.setTargets = o; weekCursor = null; return h; });
        assert(/세트 부족/.test(past), '지난 주의 모자람이 부족으로 안 보임');
        const pace = await p.evaluate(() => { const realNow = Date.now; const ws = weekStart(realNow()); Date.now = () => ws + 5 * 86400000 + 3600000; const t = data.settings.setTargets; const o = Object.assign({}, t); MUSCLES.forEach((m) => { t[m] = 99; }); weekCursor = ws; const h = muscleSetsHtml(); data.settings.setTargets = o; weekCursor = null; Date.now = realNow; return h; });
        assert(/ms-pace/.test(pace) && /ms-state lack/.test(pace), '토요일인데 페이스 선·뒤처짐 표시가 없음');
        // 월요일 아침엔 아직 해야 할 몫이 0 — 목표가 커도 경고색 없음
        const mon = await p.evaluate(() => { const realNow = Date.now; const ws = weekStart(realNow()); Date.now = () => ws + 3600000; const t = data.settings.setTargets; const o = Object.assign({}, t); MUSCLES.forEach((m) => { t[m] = 99; }); weekCursor = null; const h = muscleSetsHtml(); data.settings.setTargets = o; Date.now = realNow; return h; });
        assert(/세트 남음/.test(mon) && !/ms-state lack/.test(mon), '월요일 아침인데 경고색');
        await p.click('[data-a="hist-view"][data-v="list"]'); await p.waitForTimeout(100);
      });
      await check('운동 탭: 주간 목표가 있으면 연속 안내는 목표 카드 안에만', async () => {
        await p.evaluate(() => { data.settings.weekGoal = 3; save(); });
        await tab(p, 'settings'); await tab(p, 'workout');
        assert(await p.locator('.wk-goal').count(), '목표 카드가 없음');
        const st = await p.evaluate(() => weekStreak());
        if (st.cur && !st.thisWeek) {
          eq(await p.locator('.streak-hint').count(), 0, '연속 안내가 카드 밖에도 있음');
          assert(await p.locator('.wk-goal .wg-note').count(), '목표 카드에 연속 안내가 없음');
        } else eq(await p.locator('.streak-hint').count(), 0, '연속 안내가 카드 밖에 있음');
        await p.evaluate(() => { data.settings.weekGoal = 0; save(); });
        await tab(p, 'settings'); await tab(p, 'workout');
      });
      await check('설정 탭 하단 버전 표시가 APP_VERSION·APP_BUILD_DATE와 같음', async () => {
        await tab(p, 'settings');
        const v = await p.evaluate(() => ({ v: APP_VERSION, d: APP_BUILD_DATE, text: document.body.innerText }));
        assert(/^\d{4}-\d{2}-\d{2}$/.test(v.d), 'APP_BUILD_DATE 형식이 YYYY-MM-DD가 아님: ' + v.d);
        assert(v.text.includes('운동일지 ver.' + v.v + ' · ' + v.d), '설정 탭에 "운동일지 ver.' + v.v + ' · ' + v.d + '"가 없음');
        eq(await p.locator('[data-a="versions"]').count(), 0, 'GitHub 연결 없이 "예전 버전" 링크');
        eq(await p.locator('[data-k="keepAwake"]').count(), 0, '브라우저에 앱 전용 설정이 보임');
      });
      await check('설정 > 앱 사용 도움말: 열리고 펼치기·닫기', async () => {
        await tab(p, 'settings');
        await p.click('[data-a="help"]'); await p.waitForTimeout(300);
        const secs = p.locator('.page.in details.help-sec');
        assert(await secs.count() >= 8, '도움말 항목 수: ' + await secs.count());
        eq(await p.locator('.page.in details.help-sec[open]').count(), 1, '처음엔 첫 항목만 펼침');
        await secs.nth(2).locator('summary').click(); await p.waitForTimeout(100);
        assert((await secs.nth(2).innerText()).includes('8~12회'), '다음 목표 설명이 없음');
        assert(!(await p.locator('.page.in').innerText()).includes('**'), '굵게 표시(**)가 그대로 보임');
        assert(await noOverflow(p), '도움말이 가로로 넘침');
        await shot(p, 'help');
        await p.evaluate(() => closePage()); await p.waitForTimeout(300);
        eq(await p.locator('.page.in').count(), 0, '도움말이 닫히지 않음');
      });
      await check('상세 화면(루틴·운동 기록·종목·캘린더 날짜)이 열리고 닫힘', async () => {
        await tab(p, 'workout');
        await p.locator('[data-a="open-routine"]').first().click(); await p.waitForTimeout(300);
        assert(await p.locator('.page.in').count() === 1, '루틴 상세가 안 열림');
        assert(await noOverflow(p), '루틴 상세가 가로로 넘침');
        await shot(p, 'routine-detail');
        await p.evaluate(() => closePage()); await p.waitForTimeout(300);
        await tab(p, 'history');
        await p.locator('[data-a="open-workout"]').first().click(); await p.waitForTimeout(300);
        assert((await p.locator('.page.in').last().innerText()).includes('세트'), '운동 기록 상세 내용이 없음');
        await p.evaluate(() => closePage()); await p.waitForTimeout(300);
        await p.locator('[data-a="cal-day"]').first().click(); await p.waitForTimeout(200);
        await tab(p, 'exercises');
        await p.locator('[data-a="open-ex"]').first().click(); await p.waitForTimeout(300);
        assert(await p.locator('.page.in').count() === 1, '종목 상세가 안 열림');
        await shot(p, 'exercise-detail');
        await p.evaluate(() => closePage()); await p.waitForTimeout(300);
        assert(await p.locator('.page.in').count() === 0, '상세 화면이 닫히지 않음');
      });
    }
    await ctx.close();
  }

  // ===== 운동 진행 =====
  if (FIX) {
    console.log('\n[운동 진행]');
    const { ctx, p } = await newPage(browser, fixture, { label: '운동' });
    page = p;
    await check('루틴 시작 → 지난 기록(같은 헬스장)으로 자동 채움', async () => {
      await p.locator('.card.routine', { has: p.locator('.card-head b', { hasText: 'A · 상체' }) }).locator('[data-a="start-routine"]').click();
      await p.waitForTimeout(400);
      eq(await p.locator('.page.in section.block').count(), 5, '블록 수');
      const first = await p.evaluate(() => active.exercises[0].sets.map((s) => s.w + 'x' + s.r));
      eq(first, ['40x10', '60x12', '60x12', '60x12'], '벤치프레스 자동 채움');
    });
    await check('세트 체크 → 휴식 타이머와 볼륨 표시', async () => {
      await p.locator('.page.in [data-e="check"]').nth(1).click(); await p.waitForTimeout(300);
      assert(await p.locator('.page.in .rest-bar:not([hidden])').count(), '휴식 바가 안 보임');
      eq(await p.locator('.page.in .js-vol').innerText(), '720kg', '볼륨');
      await shot(p, 'live');
    });
    await check('다음 목표 줄 표시와 "채우기"', async () => {
      const lines = await p.locator('.page.in .goal-line').allInnerTexts();
      assert(lines.some((x) => x.includes('다음 62.5kg × 8회')), '벤치프레스 목표 줄이 없음: ' + lines.join(' / '));
      await p.locator('.page.in section.block').nth(0).locator('[data-e="goal"]').click(); await p.waitForTimeout(200);
      await p.locator('#sheet-box .sheet-item', { hasText: '채우기' }).click(); await p.waitForTimeout(200);
      eq(await p.evaluate(() => active.exercises[0].sets.map((s) => s.w + 'x' + s.r)), ['40x10', '60x12', '62.5x8', '62.5x8'], '채운 뒤(워밍업·완료 세트 제외)');
    });
    await check('종목 교체 화면엔 지금 종목이 빠지고, 세트 메뉴 제목은 화면 번호(W/1…)와 같음', async () => {
      const blk = p.locator('.page.in section.block').nth(0);
      const cur = await p.evaluate(() => exName(active.exercises[0].exId));
      await blk.locator('[data-e="block-menu"]').click(); await p.waitForTimeout(200);
      await p.locator('#sheet-box .sheet-item', { hasText: '종목 교체' }).click(); await p.waitForTimeout(400);
      const names = await p.locator('.page.in [data-p="row"]').allInnerTexts();
      assert(names.length && !names.some((t) => t.split('\n').includes(cur)), '교체 목록에 지금 종목이 있음');
      await p.locator('.page.in [data-act="page-back"]').click(); await p.waitForTimeout(400);
      const types = await p.evaluate(() => active.exercises[0].sets.map((x) => x.t));
      const firstWork = types.indexOf('n');
      await blk.locator('[data-e="set-type"]').nth(firstWork).click(); await p.waitForTimeout(250);
      eq((await p.locator('#sheet-box .sheet-title, #sheet-box .as-title, #sheet-box').first().innerText()).split('\n')[0].trim(), '1세트', '워밍업 다음 첫 본세트 제목');
      await p.evaluate(() => hideSheet()); await p.waitForTimeout(200);
    });
    await check('최소화 → 운동 탭엔 "진행 중" 카드만, 다른 탭엔 이어하기 바', async () => {
      await p.locator('.page.in [data-e="back"]').click(); await p.waitForTimeout(400);
      assert(await p.locator('.card.resume').count(), '진행 중 카드가 없음');
      assert(await p.evaluate(() => $('minibar').hidden), '운동 탭에 이어하기 바가 보임');
      await tab(p, 'history');
      assert(await p.evaluate(() => !$('minibar').hidden), '기록 탭에 이어하기 바가 안 보임');
      await p.click('#minibar'); await p.waitForTimeout(400);
    });
    await check('완료 → 체크한 세트만 기록에 저장', async () => {
      const before = await p.evaluate(() => data.workouts.length);
      await p.locator('.page.in [data-e="finish"]').click(); await p.waitForTimeout(300);
      await p.locator('#sheet-box [data-c="1"]').click(); await p.waitForTimeout(500);
      const r = await p.evaluate(() => ({ n: data.workouts.length, active: !!active, last: data.workouts[data.workouts.length - 1] }));
      eq(r.n, before + 1, '기록 수');
      assert(!r.active, '진행 중 운동이 남아 있음');
      eq(r.last.exercises.map((b) => b.sets.length), [1], '저장된 세트(체크한 1세트만)');
      const saved = JSON.parse(await p.evaluate(() => localStorage.getItem('exercise-log-v1')));
      assert(saved.workouts.length === before + 1, '로컬 저장에 반영되지 않음');
    });
    await check('종목 교체: 예전 종목의 무게·세트 메모·종목 메모가 남지 않고 새 종목 기준으로, 완료한 세트는 원래 종목으로 남김', async () => {
      const r = await p.evaluate(() => {
        const live = { mode: 'live', obj: { id: 'tmp', start: Date.now(), exercises: [] } };
        const list = [{ exId: 'e1', note: '메인 · 8~12회', rest: 120, sets: [{ t: 'w', w: 41, r: 10, done: false }, { t: 'n', w: 61, r: 10, m: '그립 넓게', done: false }, { t: 'n', w: 61, r: 10, done: false }] }];
        swapExercise(list, 0, 'e3', live);
        const a = JSON.parse(JSON.stringify(list));
        const list2 = [{ exId: 'e1', note: 'x', rest: 90, sets: [{ t: 'n', w: 61, r: 10, done: true }, { t: 'n', w: 61, r: 10, done: false }, { t: 'n', w: 61, r: 10, done: false }] }];
        swapExercise(list2, 0, 'e4', live);
        const prevE3 = previousSets('e3', Date.now(), '').filter((x) => x.t !== 'w').map((x) => x.w);
        // 루틴 편집에서도
        const rl = [{ exId: 'e1', note: 'y', rest: null, sets: [{ t: 'n', w: 99, r: 1 }] }];
        swapExercise(rl, 0, 'e3', { mode: 'routine', obj: { id: '', exercises: rl } });
        const nb = newBlock('e3', live).sets.filter((x) => x.t !== 'w').map((x) => x.w);
        return { a, b: JSON.parse(JSON.stringify(list2)), prevE3, rl, nb, prefill: data.settings.prefillPrev };
      });
      eq(r.a.length, 1, '완료 세트가 없으면 그 자리에서 바뀜');
      eq(r.a[0].exId, 'e3', '종목'); eq(r.a[0].note, '', '종목 메모가 남음'); eq(r.a[0].rest, 120, '휴식 시간은 유지');
      eq(r.a[0].sets.length, 3, '세트 수 유지'); eq(r.a[0].sets[0].t, 'w', '워밍업 구분 유지');
      assert(r.a[0].sets.every((x) => !x.m && x.done === false), '세트 메모·완료 표시가 남음');
      assert(r.a[0].sets.every((x) => x.w !== 61 && x.w !== 41), '예전 종목 무게(61kg)가 남음: ' + JSON.stringify(r.a[0].sets));
      if (r.prefill) eq(r.a[0].sets[1].w, r.prevE3[0], '새 종목 지난 기록으로 채움');
      eq(r.b.length, 2, '완료 세트가 있으면 둘로 나뉨');
      eq([r.b[0].exId, r.b[0].sets.length, r.b[0].sets[0].done], ['e1', 1, true], '완료 세트는 원래 종목에');
      eq([r.b[1].exId, r.b[1].sets.length], ['e4', 2], '남은 세트는 새 종목으로');
      assert(r.b[1].sets.every((x) => x.w !== 61 && x.w !== 41), '새 종목에 예전 무게');
      if (r.prefill) eq(r.nb.join(), r.prevE3.join(), '운동 중 종목 추가도 지난 기록으로 채움');
      eq(r.rl[0].note, '', '루틴 편집: 메모'); assert(r.rl[0].sets[0].w !== 99, '루틴 편집: 예전 무게');
    });
    await check('운동 마칠 때 루틴 반영 3가지: 기본은 루틴 종목 그대로 세트 수·무게만 / 구성 그대로 / 반영 안 함', async () => {
      // 루틴 A로 시작 → 두 번째 종목을 이번만 교체, 이번만 종목 하나 추가, 첫 종목은 세트 하나 더·무게 올림
      const run = async (mode) => {
        await p.evaluate(() => {
          const r = data.routines.find((x) => x.id === 'rA'); window.__rA = JSON.parse(JSON.stringify(r.exercises));
          startWorkout(r);
        });
        await p.waitForTimeout(300);
        await p.evaluate(() => {
          const ex = active.exercises;
          ex[0].sets.push({ t: 'n', w: 77, r: 6, done: true }); ex[0].sets[1].w = 70; ex[0].sets[1].done = true; ex[0].sets[1].m = '마지막 2회 보조';
          ex[1].exId = 'e9'; ex[1].sets[0].w = ex[1].sets[0].w || 40; ex[1].sets[0].r = ex[1].sets[0].r || 10; ex[1].sets[0].done = true;
          ex.push({ exId: 'e7', note: '', rest: null, ss: '', sets: [{ t: 'n', s: 60, done: true }] });
          saveActive();
        });
        await p.locator('.page.in [data-e="finish"]').click(); await p.waitForTimeout(300);
        const sheet = await p.locator('#sheet-box').innerText();
        if (mode === 'sets') {
          assert(/세트 수·무게만 반영/.test(sheet) && /이번에만 한 2종목은 빼고/.test(sheet), '선택지·안내가 없음: ' + sheet.slice(0, 200));
          eq(await p.locator('#sheet-box [name="fin-rt"]:checked').getAttribute('value'), 'sets', '기본 선택');
        } else await p.locator('#sheet-box [name="fin-rt"][value="' + mode + '"]').check();
        await p.locator('#sheet-box [data-c="1"]').click(); await p.waitForTimeout(600);
        return p.evaluate(() => ({ before: window.__rA, after: data.routines.find((x) => x.id === 'rA').exercises, last: data.workouts[data.workouts.length - 1] }));
      };
      let r = await run('sets');
      eq(r.after.map((b) => b.exId).join(), r.before.map((b) => b.exId).join(), '루틴 종목 목록이 바뀜');
      eq(r.after[0].sets.length, r.before[0].sets.length + 1, '첫 종목 세트 수 반영');
      eq(r.after[0].sets[1].w, 70, '첫 종목 무게 반영');
      eq(r.after[0].sets.some((x) => 'done' in x), false, '루틴에 완료 표시가 들어감');
      eq(r.after[0].sets.some((x) => x.m), false, '그날 세트 메모가 루틴에 들어감');
      eq(r.last.exercises[0].sets.some((x) => x.m === '마지막 2회 보조'), true, '기록에는 세트 메모가 남아야 함');
      eq(JSON.stringify(r.after[1]), JSON.stringify(r.before[1]), '이번에 교체한 루틴 종목이 바뀜');
      assert(r.last.exercises.some((b) => b.exId === 'e7') && r.last.exercises.some((b) => b.exId === 'e9'), '기록에는 이번 종목이 있어야 함');
      const rep = await p.evaluate(() => liveBlocksFrom([{ exId: 'e1', note: '', rest: null, sets: [{ t: 'n', w: 50, r: 5, m: '보조' }] }], false, true)[0].sets[0]);
      eq([rep.w, rep.m], [50, undefined], '다시 하기: 무게는 그대로, 세트 메모는 빼고');
      r = await run('keep');
      eq(JSON.stringify(r.after), JSON.stringify(r.before), '반영 안 함인데 루틴이 바뀜');
      r = await run('all');
      assert(r.after.some((b) => b.exId === 'e7') && r.after[1].exId === 'e9', '구성 그대로 바꾸기가 안 됨');
      await p.evaluate((b) => { data.routines.find((x) => x.id === 'rA').exercises = b; save(); }, r.before);
    });
    await ctx.close();
  }
  if (FIX) {
    const { ctx, p } = await newPage(browser, fixture, { label: '목표달성' });
    page = p;
    await check('운동 중 목표 달성 표시: 상한 채운 세트 표시, 모두 채우면 "다음엔 무게 올리기"', async () => {
      await p.locator('.card.routine', { has: p.locator('.card-head b', { hasText: 'A · 상체' }) }).locator('[data-a="start-routine"]').click();
      await p.waitForTimeout(400);
      const blk = p.locator('.page.in section.block').nth(0);
      const hits = () => blk.evaluate((b) => Array.from(b.querySelectorAll('.set-row[data-s]')).map((r) => r.classList.contains('hit') ? 1 : 0).join(''));
      await blk.locator('[data-e="check"]').nth(0).click(); await p.waitForTimeout(150);   // 워밍업 40×10
      await blk.locator('[data-e="check"]').nth(1).click(); await p.waitForTimeout(150);   // 60×12
      eq(await hits(), '0100', '상한 채운 세트 표시');
      eq(await blk.locator('.goal-done').count(), 0, '아직 다 안 했는데 달성 줄');
      await blk.locator('[data-e="check"]').nth(2).click(); await p.waitForTimeout(150);
      await blk.locator('[data-e="check"]').nth(3).click(); await p.waitForTimeout(200);
      eq(await hits(), '0111', '세 세트 모두 표시');
      const txt = await blk.locator('.goal-done').innerText();
      assert(txt.includes('모든 세트 12회 달성') && txt.includes('다음엔 62.5kg × 8회'), '달성 줄 문구: ' + txt);
      await shot(p, 'goal-done');
      await blk.locator('.set-row[data-s="3"] [data-k="r"]').fill('10'); await p.waitForTimeout(150);
      eq(await hits(), '0110', '횟수를 고치면 표시가 풀림');
      eq(await blk.locator('.goal-done').count(), 0, '횟수를 고쳤는데 달성 줄이 남음');
      await blk.locator('[data-bn]').fill('메인'); await p.waitForTimeout(150);
      eq(await hits(), '0000', '목표 범위를 지우면 표시도 사라짐');
    });
    await ctx.close();
  }
  if (FIX) {
    // 안드로이드 앱(Capacitor) 흉내: 앱이 끼워 넣는 window.Capacitor 브리지를 가짜로 만들어 어떤 폰 기능을 부르는지 기록
    const { ctx, p } = await newPage(browser, fixture, { label: '안드로이드' });
    page = p;
    await p.addInitScript(() => {
      window.__nat = [];
      window.Capacitor = { isNativePlatform: () => true, nativePromise: (pl, m, o) => {
        window.__nat.push([pl, m, JSON.parse(JSON.stringify(o || {}))]);
        const k = pl + '.' + m, o2 = window.__natR || {};
        const r = k in o2 ? o2[k] : { 'LocalNotifications.requestPermissions': { display: 'granted' }, 'LocalNotifications.checkPermissions': { display: 'granted' },
          'LocalNotifications.checkExactNotificationSetting': { exact_alarm: 'granted' }, 'LocalNotifications.schedule': { notifications: [{ id: 7001 }] }, 'RestTimer.state': { v: 2, actAt: 0 },
          'Filesystem.writeFile': { uri: 'file:///cache/backup.json' } }[k];
        return r === 'reject' ? Promise.reject(new Error('denied')) : Promise.resolve(r || {});
      }, addListener: (pl, ev, cb) => { (window.__natL = window.__natL || {})[pl + '.' + ev] = cb; } };
    });
    await p.reload(); await p.waitForTimeout(500);
    const calls = (f) => p.evaluate((f) => window.__nat.filter((c) => (c[0] + '.' + c[1]).startsWith(f)), f);
    const clear = () => p.evaluate(() => { window.__nat = []; });
    await check('안드로이드 앱: 휴식 알림 켜기 → 권한 요청, 휴식 시작 → 폰 알람 예약, 건너뛰기 → 취소', async () => {
      await tab(p, 'settings');
      assert(await p.locator('[data-a="toggle"][data-k="keepAwake"]').count(), '"운동 중 화면 켜두기" 설정이 없음');
      // 앱은 이 폰에만 따로 저장(기본 켜짐) — 동기화된 값(가상 기록은 꺼짐)을 따르지 않는다
      assert(await p.locator('[data-a="rest-notify"].on').count(), '동기화된 값이 꺼져 있다고 앱의 알림도 꺼짐');
      await p.click('[data-a="rest-notify"]'); await p.waitForTimeout(300);
      eq(await p.evaluate(() => [restNotifyOn(), localStorage.getItem('el-native-restnotify')].join()), 'false,0', '끄기');
      await p.click('[data-a="rest-notify"]'); await p.waitForTimeout(300);
      assert((await calls('LocalNotifications.requestPermissions')).length, '알림 권한을 요청하지 않음');
      eq(await p.evaluate(() => restNotifyOn()), true, '알림 설정');
      eq(await p.evaluate(() => data.settings.restNotify), false, '앱에서 켜도 동기화되는 값(웹앱 쪽)은 그대로');
      await p.evaluate(() => { data.settings.vibrate = true; save(); });
      await tab(p, 'workout'); await clear();
      await p.locator('[data-a="start-routine"]').first().click(); await p.waitForTimeout(400);
      assert((await calls('KeepAwake.keepAwake')).length, '운동 시작 때 화면 켜두기를 부르지 않음');
      await p.locator('.page.in section.block').nth(0).locator('[data-e="check"]').nth(1).click(); await p.waitForTimeout(300);
      assert((await calls('Haptics.impact')).length, '세트 체크 진동이 없음');
      // 새 앱(v2): 알람 시계 방식 예약과 상단 타이머를 RestTimer 하나로 — LocalNotifications로는 예약하지 않음
      eq((await calls('LocalNotifications.schedule')).length, 0, 'v2인데 예전 방식으로도 예약함');
      const restEnd = await p.evaluate(() => active.restEnd);
      const rt = await calls('RestTimer.start');
      assert(rt.length, '휴식 알람·상단 타이머를 시작하지 않음');
      eq(rt[rt.length - 1][2].end, restEnd, '알람 시각 = 휴식 끝');
      eq(rt[rt.length - 1][2].alarm, true, '알림 설정이 켜져 있으면 끝 알람도 예약');
      // 알림의 [+30초] → 앱 화면의 휴식 시간도 늘어남
      const tot = await p.evaluate(() => active.restTotal);
      await p.evaluate((e) => window.__natL['RestTimer.action']({ v: 2, actAt: Date.now(), actEnd: e + 30000 }), restEnd); await p.waitForTimeout(200);
      eq(await p.evaluate(() => active.restEnd), restEnd + 30000, '알림 +30초가 화면에 반영');
      eq(await p.evaluate(() => active.restTotal), tot + 30, '진행 막대 기준도 +30초');
      assert((await calls('RestTimer.state')).some((c) => c[2].consume), '반영한 알림 버튼 기록을 지우지 않음');
      // 알림의 [건너뛰기] → 앱 화면의 휴식도 끝남
      await p.evaluate(() => window.__natL['RestTimer.action']({ v: 2, actAt: Date.now(), actEnd: 0 })); await p.waitForTimeout(200);
      eq(await p.evaluate(() => active.restEnd), 0, '알림 건너뛰기가 화면에 반영');
      // 앱 안에서 다시 휴식 시작 후 건너뛰기 → 폰 알람·상단 타이머 내림
      await p.evaluate(() => { active.restTotal = 60; active.restEnd = Date.now() + 60000; saveActive(); scheduleRestNotify(); tickTimers(); }); await p.waitForTimeout(200);
      await clear();
      await p.locator('.page.in [data-e="rest-skip"]').click(); await p.waitForTimeout(200);
      assert((await calls('RestTimer.stop')).length, '건너뛰면 폰 알람·상단 타이머를 내리지 않음');
      // 휴식이 끝나도 앱이 폰 알람을 지우지 않는다 — 예전엔 화면 코드가 끝나자마자 지워서 알람이 안 오는 것처럼 보였다(실제 기기)
      await p.evaluate(() => { data.settings.sound = true; window.__beeps = 0; window.beep = () => { window.__beeps++; }; active.restTotal = 2; active.restEnd = Date.now() + 1800; saveActive(); scheduleRestNotify(); });
      await clear(); await p.waitForTimeout(2600);
      eq((await calls('RestTimer.stop')).length, 0, '휴식이 끝나자마자 폰 알람을 지움');
      eq(await p.evaluate(() => window.__beeps), 0, '폰 알람이 울리는데 앱 소리까지 겹침');
      // 앱을 만지면(=확인) 그때 알림을 내린다
      await p.mouse.click(200, 120); await p.waitForTimeout(200);
      eq((await calls('RestTimer.stop')).length, 1, '앱을 만졌는데 끝난 알람을 안 내림');
      await p.mouse.click(200, 120); await p.waitForTimeout(200);
      eq((await calls('RestTimer.stop')).length, 1, '한 번 확인한 뒤에도 또 내림');
      // 확인 전에 새 휴식이 시작됐으면 그 알람은 지우지 않는다
      await p.evaluate(() => { natEndPending = true; active.restTotal = 60; active.restEnd = Date.now() + 60000; saveActive(); scheduleRestNotify(); });
      await clear(); await p.mouse.click(200, 120); await p.waitForTimeout(200);
      eq((await calls('RestTimer.stop')).length, 0, '새 휴식의 알람을 지움');
      await p.evaluate(() => stopRest());
    });
    await check('안드로이드 앱: 알람 시험 버튼 → 5초 뒤 실제 알람 예약', async () => {
      await p.evaluate(() => { if (pages.length) closePage(pages.length); }); await p.waitForTimeout(400);
      await tab(p, 'settings'); await clear();
      await p.click('[data-a="rest-test"]'); await p.waitForTimeout(200);
      const t = (await calls('RestTimer.start')).pop();
      assert(t && t[2].alarm === true, '시험 알람을 예약하지 않음');
      const sec = (t[2].end - Date.now()) / 1000;
      assert(sec > 3 && sec <= 5, '5초 뒤가 아님: ' + sec);
      await tab(p, 'workout');
      await p.evaluate(() => openEditor('live')); await p.waitForTimeout(400);   // 다음 점검은 진행 중인 운동 화면에서
    });
    await check('안드로이드 앱: 운동을 마치면 화면 켜두기 해제, 백업은 공유 화면으로', async () => {
      await clear();
      await p.locator('.page.in [data-e="finish"]').click(); await p.waitForTimeout(300);
      await p.locator('#sheet-box [data-c="1"]').click(); await p.waitForTimeout(800);
      assert((await calls('KeepAwake.allowSleep')).length, '운동을 마쳐도 화면 켜두기가 그대로');
      if (await p.evaluate(() => pages.length)) { await p.evaluate(() => closePage(pages.length)); await p.waitForTimeout(400); }   // 마친 뒤 열리는 기록 화면
      await tab(p, 'settings'); await clear();
      await p.click('[data-a="export"]'); await p.waitForTimeout(300);
      const w = await calls('Filesystem.writeFile');
      assert(w.length && JSON.parse(w[0][2].data).workouts, '백업 파일을 만들지 않음');
      const sh = await calls('Share.share');
      eq(sh.length && sh[0][2].files[0], 'file:///cache/backup.json', '공유 화면으로 넘긴 파일');
    });
    await check('안드로이드 앱: 뒤로가기 → 메뉴·화면 닫기, 운동 탭으로, 두 번 눌러야 나감', async () => {
      const back = async () => { await p.evaluate(() => window.__natL['App.backButton']()); await p.waitForTimeout(350); };
      assert(await p.evaluate(() => typeof (window.__natL || {})['App.backButton'] === 'function'), '뒤로가기 리스너를 등록하지 않음');
      await tab(p, 'history');
      await p.locator('[data-a="open-workout"]').first().click(); await p.waitForTimeout(400);
      eq(await p.evaluate(() => pages.length), 1, '기록 상세가 열려야 함');
      await p.evaluate(() => actionSheet('테스트', [{ label: 'a' }])); await p.waitForTimeout(100);
      await back();
      eq(await p.evaluate(() => [sheetOpen, pages.length].join()), 'false,1', '메뉴만 닫힘');
      await back();
      eq(await p.evaluate(() => pages.length), 0, '화면이 닫힘');
      eq(await p.evaluate(() => currentTab), 'history', '탭은 그대로');
      await back();
      eq(await p.evaluate(() => currentTab), 'workout', '운동 탭으로');
      await clear(); await back();
      eq((await calls('App.minimizeApp')).length, 0, '한 번만 누르면 안 나감');
      await back();
      eq((await calls('App.minimizeApp')).length, 1, '두 번 누르면 나감');
    });
    await ctx.close();
  }
  if (FIX) {
    // 새 앱(v3): 휴식 끝 소리 고르기 · 홈 화면 위젯/바로가기 · 위젯에서 열기(딥링크) · 자동 백업
    const { ctx, p } = await newPage(browser, fixture, { label: '안드로이드-v3' });
    page = p;
    const rid0 = fixture.routines[0].id;
    await p.addInitScript((rid) => {
      window.__nat = []; window.__natL = {};
      window.__natR = { 'RestTimer.state': { v: 3, actAt: 0 }, 'RestTimer.getSound': JSON.parse(sessionStorage.getItem('fake-sound') || 'null') || { kind: 'default', insistent: false, title: '' },   // 폰 설정은 새로고침해도 남음
        'LocalNotifications.checkPermissions': { display: 'granted' }, 'LocalNotifications.checkExactNotificationSetting': { exact_alarm: 'granted' },
        'App.getLaunchUrl': { url: 'exerciselog://start?r=' + rid } };
      window.Capacitor = { isNativePlatform: () => true, addListener: (pl, ev, cb) => { window.__natL[pl + '.' + ev] = cb; }, nativePromise: (pl, m, o) => {
        window.__nat.push([pl, m, JSON.parse(JSON.stringify(o || {}))]);
        const k = pl + '.' + m;
        if (k === 'RestTimer.setSound') { const cur = window.__natR['RestTimer.getSound']; window.__natR['RestTimer.getSound'] = Object.assign({}, cur, o.kind ? { kind: o.kind } : {}, o.insistent != null ? { insistent: o.insistent } : {}); sessionStorage.setItem('fake-sound', JSON.stringify(window.__natR['RestTimer.getSound'])); return Promise.resolve(window.__natR['RestTimer.getSound']); }
        return Promise.resolve(window.__natR[k] || {});
      } };
    }, rid0);
    await p.reload(); await p.waitForTimeout(800);
    const calls = (f) => p.evaluate((f) => window.__nat.filter((c) => (c[0] + '.' + c[1]) === f), f);
    await check('안드로이드 앱 v3: 위젯·바로가기로 열면 그 루틴을 바로 시작 (새로고침해도 다시 안 함)', async () => {
      eq(await p.evaluate(() => active && active.routineId), rid0, '처음 켤 때 받은 주소의 루틴으로 시작');
      eq(await p.locator('.page.in').count(), 1, '운동 화면이 열림');
      await p.reload(); await p.waitForTimeout(800);
      eq(await p.locator('.page.in').count(), 0, '새로고침했는데 또 열림');
      // 앱이 떠 있을 때 바로가기 → 이어하기
      await p.evaluate(() => window.__natL['App.appUrlOpen']({ url: 'exerciselog://resume' })); await p.waitForTimeout(500);
      eq(await p.locator('.page.in').count(), 1, '이어하기 주소로 운동 화면이 안 열림');
    });
    await check('안드로이드 앱 v3: 위젯 내용과 바로가기를 지금 상태로 (진행 중이면 이어하기)', async () => {
      await p.evaluate(() => { window.__nat = []; natHomeSent = ''; window.__natL['App.pause'](); }); await p.waitForTimeout(200);
      const u = await calls('Home.update');
      assert(u.length, '위젯 내용을 넘기지 않음');
      assert(/이어하기/.test(u[0][2].btn) && u[0][2].url === 'exerciselog://resume', '진행 중인데 이어하기 버튼이 아님: ' + u[0][2].btn);
      assert(u[0][2].recent.length >= 1 && u[0][2].lastAt > 0, '최근 운동 시각이 없음');
      const sc = await calls('Home.shortcuts');
      assert(sc.length && sc[0][2].items.length >= 2 && sc[0][2].items.length <= 4, '바로가기 개수');
      eq(sc[0][2].items[0].url, 'exerciselog://resume', '첫 바로가기 = 이어하기');
      const nx = await p.evaluate(() => nextRoutine().id);
      eq(sc[0][2].items[1].url, 'exerciselog://start?r=' + encodeURIComponent(nx), '둘째 바로가기 = 다음 차례 루틴');
      // 운동을 버리면 위젯 버튼은 다음 차례 루틴 시작으로
      await p.evaluate(() => { closePage(pages.length); });
      await p.waitForTimeout(400);
      await p.evaluate(() => { active = null; saveActive(); window.__nat = []; natLeave(); }); await p.waitForTimeout(200);
      const u2 = await calls('Home.update');
      const nr = await p.evaluate(() => nextRoutine().id);
      eq(u2.length && u2[0][2].url, 'exerciselog://start?r=' + encodeURIComponent(nr), '다음 차례 루틴 시작 주소');
    });
    await check('안드로이드 앱 v3: 휴식 끝 소리 고르기 → 바꾼 뒤 들려줌, 계속 울리기 켜기', async () => {
      await tab(p, 'settings');
      assert(await p.locator('[data-a="rest-sound"]').count(), '휴식 끝 소리 설정이 없음');
      // 직접 고른 적이 없으면 처음 한 번 '알람음'으로 바꿔 둔다 (기본 알림음은 진동·무음 모드에서 소리가 안 남)
      eq(await p.evaluate(() => [natSound && natSound.kind, localStorage.getItem('el-native-sound-picked')]), ['alarm', 'auto'], '처음엔 알람음으로');
      assert((await p.locator('[data-a="rest-sound"]').locator('xpath=..').innerText()).includes('알람음'), '지금 소리 이름이 안 보임');
      // 사용자가 기본 알림음을 고르면 다시 열어도 그대로
      await p.click('[data-a="rest-sound"]'); await p.waitForTimeout(250);
      await p.locator('#sheet-box .sheet-item', { hasText: '기본 알림음' }).click(); await p.waitForTimeout(300);
      await p.reload(); await p.waitForTimeout(900); await tab(p, 'settings');
      eq(await p.evaluate(() => natSound && natSound.kind), 'default', '직접 고른 소리를 다시 바꿈');
      assert((await p.locator('[data-a="rest-sound"]').locator('xpath=..').innerText()).includes('진동·무음 모드에선'), '기본 알림음 주의 문구가 없음');
      await p.evaluate(() => { window.__nat = []; });
      await p.click('[data-a="rest-sound"]'); await p.waitForTimeout(250);
      await p.locator('#sheet-box .sheet-item', { hasText: '알람음' }).click(); await p.waitForTimeout(300);
      const ss = await calls('RestTimer.setSound');
      eq(ss.length && ss[0][2].kind, 'alarm', '알람음으로 바꾸기');
      assert((await calls('RestTimer.previewSound')).length, '바꾼 소리를 들려주지 않음');
      assert((await p.locator('[data-a="rest-sound"]').locator('xpath=..').innerText()).includes('알람음'), '바꾼 소리 이름이 안 보임');
      await p.click('[data-a="rest-insist"]'); await p.waitForTimeout(250);
      eq((await calls('RestTimer.setSound')).pop()[2].insistent, true, '계속 울리기');
      assert(await p.locator('[data-a="rest-insist"].on').count(), '계속 울리기 스위치가 안 켜짐');
    });
    await check('안드로이드 앱 v3: 못 올린 변경은 앱을 나갈 때 자동 백업에 맡기고, 폰이 올렸으면 다시 올리지 않음', async () => {
      await p.evaluate(() => {
        localStorage.setItem('wt-github-cfg', JSON.stringify({ owner: 'o', repo: 'r', branch: 'main', token: 'tok' }));
        localStorage.setItem('el-github-cache', JSON.stringify(data)); localStorage.setItem('el-github-pending', '1');
        window.__nat = []; natLeave();
      });
      const q = await calls('Backup.queue');
      assert(q.length, '자동 백업을 예약하지 않음');
      eq([q[0][2].owner, q[0][2].repo, q[0][2].token, q[0][2].path].join(), 'o,r,tok,data/exercise-log.json', '올릴 곳');
      eq(q[0][2].content, await p.evaluate(() => localStorage.getItem('el-github-cache')), '올릴 내용 = 못 올린 로컬 사본');
      // 폰이 대신 올린 뒤 앱으로 돌아옴
      await p.evaluate((id) => { window.__natR['Backup.state'] = { pending: false, doneId: id, doneSha: 'newsha', doneAt: Date.now() }; }, q[0][2].id);
      await p.evaluate(() => natBackupCheck()); await p.waitForTimeout(100);
      eq(await p.evaluate(() => store.hasPending()), false, '폰이 올렸는데 아직 못 올린 것으로 남음');
      eq(await p.evaluate(() => localStorage.getItem('el-bg-backup')), null, '백업 표시가 안 지워짐');
      // 올린 뒤 내용이 또 바뀌었으면(해시 다름) 받아들이지 않는다
      await p.evaluate(() => { localStorage.setItem('el-github-pending', '1'); window.__nat = []; natLeave(); });
      const q2 = (await calls('Backup.queue'))[0][2];
      await p.evaluate((id) => { window.__natR['Backup.state'] = { pending: false, doneId: id, doneSha: 's2' }; localStorage.setItem('el-github-cache', localStorage.getItem('el-github-cache') + ' '); }, q2.id);
      await p.evaluate(() => natBackupCheck()); await p.waitForTimeout(100);
      eq(await p.evaluate(() => store.hasPending()), true, '내용이 바뀌었는데 올라간 것으로 처리함');
      await p.evaluate(() => { localStorage.removeItem('wt-github-cfg'); localStorage.removeItem('el-github-pending'); });
    });
    await ctx.close();
  }
  if (FIX) {
    // 새 앱(v4): 운동 중 상단 알림(Workout 플러그인) — 세트 완료·−15/+15초·건너뛰기를 폰에서 누르면 기록에 반영, 위젯 3종 데이터, 주간 목표
    const { ctx, p } = await newPage(browser, fixture, { label: '안드로이드-v4' });
    page = p;
    await p.addInitScript(() => {
      window.__nat = []; window.__natL = {};
      window.__natR = { 'RestTimer.state': { v: 4, actAt: 0 }, 'RestTimer.getSound': { kind: 'default', insistent: false, title: '' },
        'Workout.state': { v: 4, on: false, seq: 0, end: 0, total: 0, q: [] },
        'LocalNotifications.checkPermissions': { display: 'granted' }, 'LocalNotifications.checkExactNotificationSetting': { exact_alarm: 'granted' } };
      window.Capacitor = { isNativePlatform: () => true, addListener: (pl, ev, cb) => { window.__natL[pl + '.' + ev] = cb; }, nativePromise: (pl, m, o) => {
        window.__nat.push([pl, m, JSON.parse(JSON.stringify(o || {}))]);
        const k = pl + '.' + m;
        if (k === 'Workout.update') return Promise.resolve({ v: 4, on: true, seq: window.__natR['Workout.state'].seq, q: [] });
        return Promise.resolve(window.__natR[k] || {});
      } };
    });
    await p.reload(); await p.waitForTimeout(800);
    const calls = (f) => p.evaluate((f) => window.__nat.filter((c) => (c[0] + '.' + c[1]) === f), f);
    const clear = () => p.evaluate(() => { window.__nat = []; });
    const lastUpd = async () => (await calls('Workout.update')).pop();
    await check('안드로이드 앱 v4: 운동을 시작하면 폰 상단 알림에 다음 세트 목록을 넘기고, 세트 체크·휴식은 Workout으로', async () => {
      await clear();
      await p.locator('[data-a="start-routine"]').first().click(); await p.waitForTimeout(800);
      const u = await lastUpd();
      assert(u, '운동 상태를 폰에 넘기지 않음');
      const a0 = await p.evaluate(() => ({ start: active.start, name: active.name, ex: exName(active.exercises[0].exId), n: active.exercises[0].sets.length, w: active.exercises[0].sets[0].t === 'w' }));
      eq(u[2].start, a0.start, '운동 시작 시각');
      eq(u[2].title, a0.name, '운동 이름');
      assert(u[2].plan.length > 0 && u[2].plan.length <= 12, '다음 세트 목록 개수: ' + u[2].plan.length);
      eq(u[2].plan[0].label, a0.ex + ' 1/' + a0.n + (a0.w ? ' 워밍업' : ''), '첫 세트 이름');
      eq(u[2].plan[0].bi + ',' + u[2].plan[0].si, '0,0', '첫 세트 위치');
      eq(u[2].alarm, true, '휴식 끝 알람 켜짐(폰 기본값)');
      eq(u[2].ongoing, true, '상단 알림 켜짐(기본값)');
      await clear();
      await p.locator('.page.in section.block').nth(0).locator('[data-e="check"]').nth(0).click(); await p.waitForTimeout(700);
      const restEnd = await p.evaluate(() => active.restEnd);
      assert(restEnd > Date.now(), '세트 체크 후 휴식이 시작되지 않음');
      const u2 = await lastUpd();
      eq(u2 && u2[2].end, restEnd, '휴식 끝 시각을 폰에 넘김');
      eq(u2[2].plan[0].si, 1, '체크한 세트는 목록에서 빠짐');
      eq((await calls('RestTimer.start')).length, 0, 'v4인데 예전 RestTimer로도 예약함');
      eq((await calls('LocalNotifications.schedule')).length, 0, 'v4인데 LocalNotifications로도 예약함');
    });
    await check('안드로이드 앱 v4: 알림의 [세트 완료]·[+15초]·[건너뛰기]가 기록과 화면에 반영 (같은 걸 두 번 반영하지 않음)', async () => {
      const u = await lastUpd();
      const it = u[2].plan[0];
      const end = Date.now() + 90000;
      await clear();
      await p.evaluate((a) => { window.__natR['Workout.state'] = { v: 4, on: true, seq: 1, end: a.end, total: 90, q: [] };
        window.__natL['Workout.action']({ v: 4, on: true, seq: 1, end: a.end, total: 90, q: [{ t: 'done', bi: a.bi, si: a.si, at: Date.now() }] }); }, { end, bi: it.bi, si: it.si });
      await p.waitForTimeout(700);
      eq(await p.evaluate((a) => !!active.exercises[a.bi].sets[a.si].done, it), true, '폰에서 완료한 세트가 체크되지 않음');
      assert(await p.evaluate((a) => active.exercises[a.bi].sets[a.si].r > 0, it), '빈 칸을 지난 기록으로 채우지 않음');
      eq(await p.evaluate(() => active.restEnd), end, '폰이 시작한 휴식을 따름');
      assert((await calls('Workout.state')).some((c) => c[2].consume), '반영한 버튼 기록을 지우지 않음');
      assert(await p.locator('.page.in section.block').nth(it.bi).locator('[data-e="check"]').nth(it.si).evaluate((e) => e.classList.contains('on')), '운동 화면의 체크 표시가 안 바뀜');
      const u3 = await lastUpd();
      eq(u3 && u3[2].seen, 1, '폰의 변경 번호를 확인했다고 알림');
      assert(u3[2].plan[0].bi !== it.bi || u3[2].plan[0].si !== it.si, '완료한 세트가 목록에 남음');
      // 같은 이벤트가 또 와도(큐 비움 전) 다시 반영하지 않는다 — seq가 같으면 무시
      const doneCount = await p.evaluate(() => active.exercises.reduce((n, b) => n + b.sets.filter((s) => s.done).length, 0));
      await p.evaluate(() => window.__natL['Workout.action']({ v: 4, on: true, seq: 1, end: active.restEnd, total: 90, q: [] })); await p.waitForTimeout(300);
      eq(await p.evaluate(() => active.exercises.reduce((n, b) => n + b.sets.filter((s) => s.done).length, 0)), doneCount, '같은 변경을 두 번 반영함');
      // +15초
      const tot = await p.evaluate(() => active.restTotal);
      await p.evaluate((e) => window.__natL['Workout.action']({ v: 4, on: true, seq: 2, end: e + 15000, total: 105, q: [] }), end); await p.waitForTimeout(300);
      eq(await p.evaluate(() => active.restEnd), end + 15000, '+15초가 화면에 반영');
      eq(await p.evaluate(() => active.restTotal), 105, '진행 막대 기준');
      // 건너뛰기
      await p.evaluate(() => window.__natL['Workout.action']({ v: 4, on: true, seq: 3, end: 0, total: 105, q: [] })); await p.waitForTimeout(300);
      eq(await p.evaluate(() => active.restEnd), 0, '건너뛰기가 화면에 반영');
      // 앱을 다시 열었을 때(이벤트를 못 받음) 쌓인 완료도 반영
      const nxt = (await lastUpd())[2].plan[0];
      await p.evaluate((a) => { window.__natR['Workout.state'] = { v: 4, on: true, seq: 4, end: 0, total: 0, q: [{ t: 'done', bi: a.bi, si: a.si, at: Date.now() }] }; }, nxt);
      await p.evaluate(() => nat('Workout', 'state').then(natWorkoutApply)); await p.waitForTimeout(400);
      eq(await p.evaluate((a) => !!active.exercises[a.bi].sets[a.si].done, nxt), true, '돌아왔을 때 쌓인 완료를 반영하지 않음');
      await p.evaluate(() => { window.__natR['Workout.state'] = { v: 4, on: true, seq: 4, end: 0, total: 0, q: [] }; });
      // 폰이 예전 목록을 보고 있을 때 화면에서 맨 위에 종목을 넣으면 번호가 밀린다 — 폰이 보던 그 세트를 체크해야 함
      await p.evaluate(() => natWorkoutSync(true)); await p.waitForTimeout(200);
      const pl = (await lastUpd())[2].plan[0];
      const pressedAt = await p.evaluate(() => Date.now());
      const r2 = await p.evaluate((a) => {
        const ref = active.exercises[a.bi].sets[a.si];
        active.exercises.unshift({ exId: 'e9', note: '', rest: null, sets: [{ t: 'n', done: false }] });   // 아직 폰엔 안 보낸 변경
        return { refIdx: a.bi + 1 };
      }, pl);
      await p.evaluate((a) => natWorkoutApply({ v: 4, on: true, seq: 5, end: 0, total: 0, q: [{ t: 'done', bi: a.bi, si: a.si, at: a.at }] }), { bi: pl.bi, si: pl.si, at: pressedAt });
      await p.waitForTimeout(300);
      eq(await p.evaluate(() => !!active.exercises[0].sets[0].done), false, '번호가 밀려 엉뚱한(새로 넣은) 세트를 체크함');
      eq(await p.evaluate((a) => !!active.exercises[a.refIdx].sets[a.si].done, { refIdx: r2.refIdx, si: pl.si }), true, '폰이 보던 세트가 체크되지 않음');
      await p.evaluate(() => { active.exercises.shift(); saveActive(); window.__natR['Workout.state'] = { v: 4, on: true, seq: 5, end: 0, total: 0, q: [] }; });
    });
    await check('안드로이드 앱 v4: 휴식이 끝나도 폰 알람을 지우지 않고, 앱을 만지면 Workout.ack', async () => {
      await p.evaluate(() => { data.settings.sound = true; window.__beeps = 0; window.beep = () => { window.__beeps++; }; active.restTotal = 2; active.restEnd = Date.now() + 1500; saveActive(); scheduleRestNotify(); });
      await clear(); await p.waitForTimeout(2300);
      eq((await calls('Workout.stop')).length + (await calls('RestTimer.stop')).length, 0, '휴식이 끝나자마자 폰 알람을 지움');
      eq(await p.evaluate(() => window.__beeps), 0, '폰이 울리는데 앱 소리까지 겹침');
      await p.mouse.click(200, 120); await p.waitForTimeout(200);
      eq((await calls('Workout.ack')).length, 1, '앱을 만졌는데 끝난 알람을 안 내림');
    });
    await check('안드로이드 앱 v4: 슈퍼세트는 번갈아(A1·B1·A2·B2), 묶음 중간은 휴식 0', async () => {
      const r = await p.evaluate(() => {
        const ids = data.exercises.slice(0, 2).map((e) => e.id);
        const o = { id: 'tmp', start: Date.now(), exercises: [
          { exId: ids[0], ss: 's1', rest: 60, sets: [{ t: 'n', w: 10, r: 5 }, { t: 'n', w: 10, r: 5 }] },
          { exId: ids[1], ss: 's1', rest: 60, sets: [{ t: 'n', w: 20, r: 5 }, { t: 'n', w: 20, r: 5 }] }] };
        return natPlan(o).map((x) => x.bi + '' + x.si + ':' + x.rest).join(' ');
      });
      eq(r, '00:0 10:60 01:0 11:60', '슈퍼세트 순서·휴식');
    });
    await check('안드로이드 앱 v4: 상단 알림 끄기 스위치, 운동 중엔 알람 시험 막기, 운동을 마치면 Workout.stop', async () => {
      await p.evaluate(() => { if (pages.length) closePage(pages.length); }); await p.waitForTimeout(400);
      await tab(p, 'settings');
      assert(await p.locator('[data-a="ongoing"].on').count(), '운동 중 상단 알림 스위치가 없음(또는 꺼져 있음)');
      await clear();
      await p.click('[data-a="ongoing"]'); await p.waitForTimeout(300);
      eq(await p.evaluate(() => localStorage.getItem('el-native-ongoing')), '0', '이 폰에만 저장');
      eq((await lastUpd())[2].ongoing, false, '끈 것을 폰에 알리지 않음');
      await p.click('[data-a="ongoing"]'); await p.waitForTimeout(300);
      eq(await p.locator('[data-a="fullscreen"]').count(), 0, 'v4 설치본엔 잠금화면 큰 화면 스위치가 없어야 함');
      // v5 설치본: 잠금화면 큰 화면 스위치
      await p.evaluate(() => { natV5 = true; refreshTab(); }); await p.waitForTimeout(150);
      assert(await p.locator('[data-a="fullscreen"].on').count(), '잠금화면 큰 화면 스위치가 없음(기본 켜짐)');
      await clear(); await p.click('[data-a="fullscreen"]'); await p.waitForTimeout(300);
      eq(await p.evaluate(() => localStorage.getItem('el-native-full')), '0', '이 폰에만 저장');
      eq((await lastUpd())[2].full, false, '끈 것을 폰에 알리지 않음');
      await p.click('[data-a="fullscreen"]'); await p.waitForTimeout(300);
      await clear();
      await p.click('[data-a="rest-test"]'); await p.waitForTimeout(200);
      eq((await calls('Workout.update')).filter((c) => c[2].test).length, 0, '운동 중인데 시험 알람으로 덮어씀');
      await tab(p, 'workout');
      await p.evaluate(() => openEditor('live')); await p.waitForTimeout(400);
      await clear();
      await p.locator('.page.in [data-e="finish"]').click(); await p.waitForTimeout(300);
      await p.locator('#sheet-box [data-c="1"]').click(); await p.waitForTimeout(900);
      assert((await calls('Workout.stop')).length, '운동을 마쳤는데 상단 알림을 안 내림');
      if (await p.evaluate(() => pages.length)) { await p.evaluate(() => closePage(pages.length)); await p.waitForTimeout(400); }
      await tab(p, 'settings'); await clear();
      await p.click('[data-a="rest-test"]'); await p.waitForTimeout(200);
      const t = (await calls('Workout.update')).pop();
      assert(t && t[2].test && t[2].alarm, '알람 시험을 예약하지 않음');
      const sec = (t[2].end - Date.now()) / 1000;
      assert(sec > 3 && sec <= 5, '5초 뒤가 아님: ' + sec);
      await p.waitForTimeout(5800);
      await p.mouse.click(200, 120); await p.waitForTimeout(200);
      assert((await calls('Workout.ack')).length && (await calls('Workout.stop')).length, '시험이 끝났는데 알림을 안 내림');
    });
    await check('안드로이드 앱 v4: 위젯 3종 데이터(날짜별 기록·루틴 4개·주간 목표) + 주간 목표 설정·운동 탭 카드', async () => {
      await tab(p, 'settings');
      await p.click('[data-a="wg-inc"]'); await p.waitForTimeout(150); await p.click('[data-a="wg-inc"]'); await p.waitForTimeout(150); await p.click('[data-a="wg-inc"]'); await p.waitForTimeout(200);
      eq(await p.evaluate(() => data.settings.weekGoal), 3, '주간 목표 설정');
      await tab(p, 'workout');
      assert(await p.locator('.wk-goal').count(), '운동 탭에 이번 주 목표 카드가 없음');
      eq(await p.locator('.wk-goal .wg-days span').count(), 7, '요일 7칸');
      const n = await p.evaluate(() => { const ws = weekStart(Date.now()); return data.workouts.filter((w) => w.start >= ws).length; });
      assert((await p.locator('.wk-goal').innerText()).includes(n >= 3 ? '목표 달성' : n + ' / 3'), '이번 주 진행 표시');
      await clear();
      await p.evaluate(() => { natHomeSent = ''; window.__natL['App.pause'](); }); await p.waitForTimeout(200);
      const u = (await calls('Home.update'))[0][2];
      eq(u.weekGoal, 3, '위젯에 주간 목표');
      assert(/^\d{8}:\d+:\d+(,\d{8}:\d+:\d+)*$/.test(u.days), '날짜별 기록 모양: ' + u.days.slice(0, 40));
      const exp = await p.evaluate(() => { const f = weekStart(Date.now()) - 16 * 7 * 86400000; return data.workouts.filter((w) => w.start >= f).length; });
      eq(u.days.split(',').reduce((s, x) => s + Number(x.split(':')[2]), 0), exp, '최근 17주 운동 횟수 합');
      assert(u.routines.length >= 1 && u.routines.length <= 4, '빠른 시작 루틴 개수');
      eq(u.routines.filter((r) => r.next).length, 1, '다음 차례 표시는 하나');
      eq(u.routines[0].id, await p.evaluate(() => nextRoutine().id), '다음 차례 루틴이 맨 위');
      // 달력 위젯 → 기록 탭
      await p.evaluate(() => window.__natL['App.appUrlOpen']({ url: 'exerciselog://history' })); await p.waitForTimeout(400);
      eq(await p.evaluate(() => currentTab), 'history', '달력 위젯에서 기록 탭으로');
    });
    await ctx.close();
  }
  {
    // 깨진 기록·이상한 백업 모양 (무작위 점검 tests/fuzz.js에서 찾은 것)
    const ctx = await browser.newContext({ locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
    await ctx.route(/jsdelivr/, (r) => r.abort());
    const p = await ctx.newPage(); page = p;
    p.on('pageerror', (e) => pageErrors.push('깨진기록 ' + e.message));
    await p.addInitScript(() => { if (!sessionStorage.getItem('once')) { sessionStorage.setItem('once', 1); localStorage.setItem('exercise-log-v1', '{"workouts":[{"start":1,'); } });
    await p.goto(BASE); await p.waitForTimeout(600);
    await check('저장된 기록이 깨져 있으면 원래 내용을 따로 보관하고 알림 · 이상한 모양도 안 터지고 두 번 정리해도 같음', async () => {
      const kept = await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('exercise-log-v1-broken-')).map((k) => localStorage.getItem(k)));
      eq(kept, ['{"workouts":[{"start":1,'], '깨진 원래 내용을 보관하지 않음');
      const r = await p.evaluate(() => {
        const inputs = [null, '\u0000', 5, [], { routines: ['x', { exercises: 'abc', name: [] }] }, { workouts: [{ start: 5, exercises: 'x', name: [], id: [] }] },
          { exercises: [{ id: 'a', name: '   ' }, { id: [], name: 'b' }] }, { routines: [{ id: [], exercises: [{ sets: 'x' }] }] }, { workouts: [{ start: 9, exercises: ['', 0, { sets: ['', 'x', null] }] }] }];
        return inputs.map((x) => { try { const a = normalize(x), b = normalize(JSON.parse(JSON.stringify(a))); return JSON.stringify(a) === JSON.stringify(b) ? 'ok' : 'diff'; } catch (e) { return 'throw ' + e.message; } });
      });
      eq(r, ['ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok'], '이상한 모양 정리');
      eq(await p.evaluate(() => normalize({ exercises: [{ id: 'a', name: '   ' }] }).exercises.length), 0, '이름이 공백뿐인 종목은 버림');
    });
    await ctx.close();
  }
  {
    // 서머타임이 있는 곳(런던, 10월 말 시간 변경)에서도 12주 막대·이번 주 목표 카드가 자정 기준으로 맞는지 — 86400000을 곱하면 한 시간씩 어긋났음
    const now = new Date('2026-11-12T12:00:00Z'), W = [];
    for (let i = 0; i < 14; i++) { const t = Date.UTC(2026, 10, 11, 9) - i * 7 * 86400000; W.push({ id: 'd' + i, name: 'A', start: t, end: t + 3600000, u: t, exercises: [{ exId: 'e1', sets: [{ w: 100, r: 5 }] }] }); }
    const dst = { v: 1, exercises: [{ id: 'e1', name: '벤치', muscle: '가슴', type: 'wr', u: 1 }], workouts: W, routines: [], settings: { weekGoal: 3 } };
    const { ctx, p } = await newPage(browser, dst, { label: '서머타임', tz: 'Europe/London', now });
    page = p;
    await check('서머타임 지역: 12주 막대가 시간 변경 전 주도 빠짐없이 세고, 주 시작은 월요일 0시', async () => {
      await tab(p, 'history');
      await p.evaluate(() => { histView = 'stats'; refreshTab(); }); await p.waitForTimeout(150);
      const bars = await p.$$eval('[data-a="wk-jump"]', (bs) => bs.map((b) => { const d = new Date(+b.dataset.ws); return [d.getDay(), d.getHours(), b.getAttribute('aria-label')]; }));
      eq(bars.length, 12, '막대 수');
      bars.forEach((b) => { eq([b[0], b[1]], [1, 0], '주 시작이 월요일 0시가 아님 ' + b[2]); assert(/ 500kg/.test(b[2]), '빠진 주: ' + b[2]); });
      await tab(p, 'workout');
      assert((await p.locator('.wk-goal').innerText()).includes('1 / 3'), '이번 주 목표 카드 횟수');
    });
    await ctx.close();
  }
  if (FIX) {
    // 새 앱(v6): 폰 안 자동 백업(LocalBackup) · 새 설치 파일(APK) 알림
    const { ctx, p } = await newPage(browser, fixture, { label: '안드로이드-v6' });
    page = p;
    await ctx.route(/api\.github\.com\/repos\/o\/r\/releases\/tags\/android/, (r) => r.fulfill({ status: 200, contentType: 'application/json',
      body: JSON.stringify({ name: '운동일지 안드로이드 앱 (빌드 42)', html_url: 'https://github.com/o/r/releases/tag/android' }) }));
    await p.addInitScript(() => {
      window.__nat = []; window.__natL = {};
      window.__natR = { 'RestTimer.state': { v: 6, actAt: 0 }, 'RestTimer.getSound': { kind: 'default', insistent: false, title: '' },
        'Workout.state': { v: 6, on: false, seq: 0, end: 0, total: 0, q: [] }, 'App.getInfo': { build: '40', version: '1.0.40' },
        'LocalBackup.save': { ok: true, where: '다운로드/운동일지' },
        'LocalNotifications.checkPermissions': { display: 'granted' }, 'LocalNotifications.checkExactNotificationSetting': { exact_alarm: 'granted' } };
      window.Capacitor = { isNativePlatform: () => true, addListener: (pl, ev, cb) => { window.__natL[pl + '.' + ev] = cb; }, nativePromise: (pl, m, o) => {
        window.__nat.push([pl, m, JSON.parse(JSON.stringify(o || {}))]);
        return Promise.resolve(window.__natR[pl + '.' + m] || {});
      } };
    });
    await p.reload(); await p.waitForTimeout(800);
    const calls = (f) => p.evaluate((f) => window.__nat.filter((c) => (c[0] + '.' + c[1]) === f), f);
    await check('안드로이드 앱 v6: 앱을 나갈 때 폰에 그날 백업 (바뀐 게 없으면 다시 안 씀), 지금 저장 버튼', async () => {
      await p.evaluate(() => { window.__nat = []; window.__natL['App.pause'](); }); await p.waitForTimeout(200);
      let sv = await calls('LocalBackup.save');
      eq(sv.length, 1, '앱을 나갈 때 폰에 백업하지 않음');
      assert(/^운동일지-백업-\d{4}-\d{2}-\d{2}\.json$/.test(sv[0][2].name), '파일 이름: ' + sv[0][2].name);
      eq(sv[0][2].keep, 14, '보관 개수');
      eq(JSON.parse(sv[0][2].content).workouts.length, fixture.workouts.length, '백업 내용 = 전체 기록');
      await p.evaluate(() => { window.__nat = []; window.__natL['App.pause'](); }); await p.waitForTimeout(200);
      eq((await calls('LocalBackup.save')).length, 0, '바뀐 게 없는데 또 씀');
      await p.evaluate(() => { data.settings.rest = 95; window.__nat = []; window.__natL['App.pause'](); }); await p.waitForTimeout(200);
      eq((await calls('LocalBackup.save')).length, 1, '바뀌었는데 안 씀');
      await tab(p, 'settings');
      assert(await p.locator('[data-a="localbk"].on').count(), '폰에 자동 백업 스위치가 없음');
      assert((await p.locator('[data-a="localbk"]').locator('xpath=..').innerText()).includes('마지막'), '마지막 백업 시각이 안 보임');
      await p.click('[data-a="localbk"]'); await p.waitForTimeout(150);
      await p.evaluate(() => { data.settings.rest = 100; window.__nat = []; window.__natL['App.pause'](); }); await p.waitForTimeout(200);
      eq((await calls('LocalBackup.save')).length, 0, '꺼 뒀는데 씀');
      await p.click('[data-a="localbk-now"]'); await p.waitForTimeout(250);
      eq((await calls('LocalBackup.save')).length, 1, '지금 저장 버튼');
      await p.click('[data-a="localbk"]'); await p.waitForTimeout(150);
    });
    await check('안드로이드 앱 v6: 새 설치 파일(빌드 번호가 더 큼)이 있으면 설정 맨 위에 알림, 같으면 안 띄움', async () => {
      await p.evaluate(() => { localStorage.setItem('wt-github-cfg', JSON.stringify({ owner: 'o', repo: 'r', branch: 'main', token: 'x' })); localStorage.removeItem('el-apk-check'); });
      const r = await p.evaluate(() => natCheckApk(true));
      eq(r && r.n, 42, '릴리스 빌드 번호');
      await tab(p, 'workout'); await tab(p, 'settings');
      assert((await p.locator('.apk-new').innerText()).includes('빌드 40 → 새 빌드 42'), '새 설치 파일 알림이 없음');
      assert(await p.locator('[data-a="apk-get"]').count(), '받기 버튼이 없음');
      await p.evaluate(() => { window.__natR['App.getInfo'] = { build: '42' }; });
      await p.evaluate(() => natCheckApk()); await tab(p, 'workout'); await tab(p, 'settings');
      eq(await p.locator('.apk-new').count(), 0, '같은 빌드인데 알림이 뜸');
      await p.evaluate(() => { localStorage.removeItem('wt-github-cfg'); });
    });
    await ctx.close();
  }
  if (FIX) {
    const fx = JSON.parse(JSON.stringify(fixture)); fx.settings.restNotify = true; fx.settings.sound = true;
    const { ctx, p } = await newPage(browser, fx, { label: '안드로이드-권한' });
    page = p;
    await p.addInitScript(() => {
      window.__nat = []; window.__natR = { 'LocalNotifications.checkPermissions': { display: 'prompt' }, 'LocalNotifications.requestPermissions': { display: 'granted' }, 'LocalNotifications.schedule': 'reject' };
      window.Capacitor = { isNativePlatform: () => true, addListener: () => {}, nativePromise: (pl, m, o) => {
        window.__nat.push([pl, m]); const k = pl + '.' + m, r = window.__natR[k];
        return r === 'reject' ? Promise.reject(new Error('x')) : Promise.resolve(r || {});
      } };
    });
    await p.reload(); await p.waitForTimeout(600);
    const has = (k) => p.evaluate((k) => window.__nat.some((c) => c[0] + '.' + c[1] === k), k);
    await check('안드로이드 앱(예전 설치본): 동기화로 켜져 온 알림 설정이면 권한을 요청, 알람 예약이 거절돼도 앱이 직접 울림', async () => {
      assert(await has('LocalNotifications.requestPermissions'), '앱을 켰을 때 알림 권한을 요청하지 않음');
      await p.locator('[data-a="start-routine"]').first().click(); await p.waitForTimeout(400);
      await p.evaluate(() => { window.__beeps = 0; window.beep = () => { window.__beeps++; }; document.addEventListener('visibilitychange', (e) => e.stopImmediatePropagation(), true); });
      await p.evaluate(() => { active.restTotal = 2; active.restEnd = Date.now() + 1500; saveActive(); scheduleRestNotify(); });
      await p.waitForTimeout(300);
      eq(await p.evaluate(() => restSwScheduled), false, '예약이 거절됐는데 예약된 것으로 남음');
      await p.waitForTimeout(1800);
      eq(await p.evaluate(() => window.__beeps), 1, '앱 소리');
    });
    await ctx.close();
  }
  if (FIX) {
    const { ctx, p } = await newPage(browser, fixture, { label: '키보드' });
    page = p;
    const row = (j) => p.locator('.page.in section.block').nth(0).locator('.set-row[data-s="' + j + '"]');
    const set = (j) => p.evaluate((j) => { const s = active.exercises[0].sets[j]; return s.w + 'x' + s.r; }, j);
    // 폰 키보드가 input 이벤트 없이 값을 넘기는 경우를 흉내: 칸에 글자만 넣고 이벤트는 보내지 않는다
    const silent = async (j, k, v) => { const i = row(j).locator('[data-k="' + k + '"]'); await i.focus(); await i.evaluate((el, v) => { el.value = v; }, v); };
    await check('키보드를 내릴 때 숫자가 되돌아가지 않음 (입력 이벤트 없이 값이 들어온 경우 포함)', async () => {
      await p.locator('[data-a="start-routine"]').first().click(); await p.waitForTimeout(400);
      await silent(1, 'w', '65'); await p.mouse.click(5, 250); await p.waitForTimeout(150);
      eq(await set(1), '65x12', '바깥을 눌러 키보드 내림');
      await silent(1, 'r', '9'); await row(1).locator('[data-e="check"]').click(); await p.waitForTimeout(200);
      eq(await set(1), '65x9', '바로 체크');
      await silent(1, 'w', '67.5');
      await row(1).locator('[data-e="set-type"]').click(); await p.waitForTimeout(200);
      await p.locator('#sheet-box .sheet-item', { hasText: '세트 메모' }).click(); await p.waitForTimeout(250);
      await p.fill('#sm-text', '메모'); await p.click('#sheet-box [data-c="1"]'); await p.waitForTimeout(250);
      eq(await set(1), '67.5x9', '세트 메모 저장 뒤 데이터');
      eq(await row(1).locator('[data-k="w"]').inputValue(), '67.5', '세트 메모 저장 뒤 화면');
      eq(JSON.parse(await p.evaluate(() => localStorage.getItem('exercise-log-active'))).exercises[0].sets[1].w, 67.5, '저장본');
    });
    await check('세트 숫자 해석: 쉼표 소수점·범위 초과·숫자 아님', async () => {
      const typeIn = async (j, k, v) => { const i = row(j).locator('[data-k="' + k + '"]'); await i.click(); await i.selectText(); await p.keyboard.press('Backspace'); if (v) await p.keyboard.type(v); await p.mouse.click(5, 250); await p.waitForTimeout(150); };
      await typeIn(2, 'w', '62,5'); eq(await set(2), '62.5x12', '62,5');
      eq(await row(2).locator('[data-k="w"]').inputValue(), '62.5', '62,5 화면');
      await typeIn(2, 'w', '999'); eq(await set(2), '500x12', '999 → 상한');
      assert((await p.locator('#toast').innerText()).includes('500kg'), '상한 안내가 없음');
      await typeIn(2, 'r', '1o'); eq(await set(2), '500x1', '숫자 아닌 글자는 무시하고 마지막으로 읽힌 값(1) 유지');
      eq(await row(2).locator('[data-k="r"]').inputValue(), '1', '숫자 아님 → 저장된 값으로 표시');
      await typeIn(2, 'w', ''); eq(await set(2), 'undefinedx1', '비우면 지움');
    });
    await ctx.close();
  }
  if (FIX) {
    const { ctx, p } = await newPage(browser, fixture, { label: '두 창' });
    page = p;
    const p2 = await ctx.newPage();
    p2.on('pageerror', (e) => pageErrors.push('두 창(2) ' + e.message));
    const blk = (P) => P.locator('.page.in section.block').nth(0);
    const w1 = (P) => P.evaluate(() => JSON.parse(localStorage.getItem('exercise-log-active')).exercises[0].sets[1].w);
    await check('앱이 두 창으로 열려 있어도, 오래된 창에서 세트 메모·체크를 해도 고친 무게가 되돌아가지 않음', async () => {
      await p.locator('[data-a="start-routine"]').first().click(); await p.waitForTimeout(400);
      await blk(p).locator('[data-e="check"]').nth(1).click(); await p.waitForTimeout(200);
      await p2.goto(BASE); await p2.waitForTimeout(500);
      await p2.locator('#minibar, [data-a="resume"]').first().click(); await p2.waitForTimeout(400);
      await blk(p2).locator('.set-row[data-s="1"] [data-k="w"]').fill('65'); await p2.waitForTimeout(200);
      await p.bringToFront(); await p.waitForTimeout(100);
      eq(await blk(p).locator('.set-row[data-s="1"] [data-k="w"]').inputValue(), '65', '첫 창 화면에 반영');
      await blk(p).locator('.set-row[data-s="1"] [data-e="set-type"]').click(); await p.waitForTimeout(200);
      await p.locator('#sheet-box .sheet-item', { hasText: '세트 메모' }).click(); await p.waitForTimeout(250);
      await p.fill('#sm-text', '그립 넓게'); await p.click('#sheet-box [data-c="1"]'); await p.waitForTimeout(250);
      eq(await blk(p).locator('.set-row[data-s="1"] [data-k="w"]').inputValue(), '65', '메모 뒤 화면 무게');
      eq(await w1(p), 65, '메모 뒤 저장된 무게');
      await blk(p).locator('[data-e="check"]').nth(2).click(); await p.waitForTimeout(200);
      eq(await w1(p), 65, '다른 세트 체크 뒤 저장된 무게');
      await p2.bringToFront(); await p2.waitForTimeout(100);
      eq(await p2.evaluate(() => active.exercises[0].sets[1].m), '그립 넓게', '두 번째 창에 메모 반영');
    });
    await check('한 창에서 운동을 마치면 다른 창의 운동 화면이 닫히고 기록도 합쳐짐', async () => {
      const before = await p.evaluate(() => data.workouts.length);
      await p2.locator('.page.in [data-e="finish"]').click(); await p2.waitForTimeout(300);
      await p2.locator('#sheet-box [data-c="1"]').click(); await p2.waitForTimeout(500);
      await p.bringToFront(); await p.waitForTimeout(500);
      eq(await p.evaluate(() => !!active), false, '첫 창에 진행 중 운동이 남음');
      eq(await p.locator('.page.in').count(), 0, '첫 창 운동 화면이 안 닫힘');
      eq(await p.evaluate(() => data.workouts.length), before + 1, '첫 창 기록 수');
      await p.evaluate(() => { data.settings.rest = 100; save(); }); await p.waitForTimeout(200);
      const saved = JSON.parse(await p.evaluate(() => localStorage.getItem('exercise-log-v1')));
      eq(saved.workouts.length, before + 1, '첫 창에서 저장해도 마친 운동이 남음');
      eq(await p.evaluate(() => localStorage.getItem('exercise-log-active')), null, '진행 중 운동이 되살아남');
    });
    await ctx.close();
  }

  // ===== 루틴·제안 =====
  if (FIX) {
    console.log('\n[루틴 · 다음 목표]');
    const { ctx, p } = await newPage(browser, fixture, { label: '루틴' });
    page = p;
    await check('루틴 보관 → 되돌리기 → 보관함 → 꺼내기', async () => {
      const count = () => p.evaluate(() => ({ live: document.querySelectorAll('.card.routine').length, toggle: !!document.querySelector('.arch-toggle') }));
      eq(await count(), { live: 3, toggle: false }, '처음');
      const fav = p.locator('.card.routine').first();
      await fav.locator('[data-a="routine-menu"]').click(); await p.waitForTimeout(200);
      await p.locator('#sheet-box .sheet-item', { hasText: '보관하기' }).click(); await p.waitForTimeout(200);
      eq(await count(), { live: 2, toggle: true }, '보관 후');
      eq(await p.evaluate(() => ({ a: data.routines[0].arch, f: data.routines[0].fav })), { a: true, f: false }, '보관하면 즐겨찾기 해제');
      await p.click('.toast-act'); await p.waitForTimeout(200);
      eq(await p.evaluate(() => ({ a: !!data.routines[0].arch, f: data.routines[0].fav })), { a: false, f: true }, '되돌리기');
      const old = p.locator('.card.routine', { has: p.locator('.card-head b', { hasText: '옛 루틴' }) });
      await old.locator('[data-a="routine-menu"]').click(); await p.waitForTimeout(200);
      await p.locator('#sheet-box .sheet-item', { hasText: '보관하기' }).click(); await p.waitForTimeout(200);
      await p.click('.arch-toggle'); await p.waitForTimeout(200);
      eq(await p.locator('.arch-row').count(), 1, '보관함 줄 수');
      await shot(p, 'archive');
      const saved = JSON.parse(await p.evaluate(() => localStorage.getItem('exercise-log-v1')));
      eq(saved.routines.filter((r) => 'arch' in r).map((r) => r.name), ['옛 루틴'], 'arch 키는 보관한 루틴에만');
      await p.click('.arch-row [data-a="routine-unarch"]'); await p.waitForTimeout(200);
      eq(await count(), { live: 3, toggle: false }, '꺼낸 뒤');
    });
    await check('다음 목표 제안 4종(up·fill·down·reps) 계산', async () => {
      const g = await p.evaluate(() => {
        const f = (id, note) => { const x = nextGoal(id, note, Infinity, ''); return x && x.kind + ' ' + x.short; };
        return [f('e1', '8~12회'), f('e4', '12~15회'), f('e3', '8~10회'), f('e5', '6~10회'), f('e2', '')];
      });
      eq(g, ['up 62.5kg × 8회', 'fill 모든 세트 10kg', 'down 100kg × 8회', 'reps 맨몸 × 10회', null], '제안');
    });
    await check('메모의 목표 범위 바꾸기·지우기', async () => {
      const r = await p.evaluate(() => [noteWithRange('메인 · 8~12회', 10, 15), noteWithRange('메인 · 8~12회', 0), noteWithRange('A · 10~12회 · 또는 B', 0),
        noteWithRange('', 8, 12), noteWithRange('스트랩(2~)', 8, 10), repRange('스트랩(2~)'), repRange('8-12회')]);
      eq(r, ['메인 · 10~15회', '메인', 'A · 또는 B', '8~12회', '8~10회 · 스트랩(2~)', null, [8, 12]], 'noteWithRange/repRange');
    });
    await ctx.close();
  }

  // ===== 종목 탭 =====
  if (FIX) {
    console.log('\n[종목 탭]');
    const { ctx, p } = await newPage(browser, fixture, { label: '종목' });
    page = p;
    await tab(p, 'exercises');
    const names = () => p.evaluate(() => Array.from(document.querySelectorAll('#ex-list .list-row b')).map((x) => x.textContent));
    await check('부위별: 지금 쓰는 종목만 펼치고, 예전 헬스장·안 쓴 종목은 접어 둠', async () => {
      const n = await names();
      assert(!n.includes('바벨로우') && !n.includes('케이블크로스오버'), '접혀야 할 종목이 보임: ' + n.join(', '));
      eq(n.length, 8, '지금 쓰는 종목 수');
      eq(await p.locator('[data-a="ex-fold"]').allInnerTexts(), ['예전 헬스장에서만 한 종목 1', '안 쓴 종목 1'], '접힌 목록');
      await p.click('[data-a="ex-fold"][data-k="old"]'); await p.waitForTimeout(150);
      assert((await names()).includes('바벨로우'), '펼쳐도 바벨로우가 안 보임');
      assert((await p.locator('#ex-list').innerText()).includes('마지막'), '마지막 사용일 표시가 없음');
      await p.click('[data-a="ex-fold"][data-k="unused"]'); await p.waitForTimeout(150);
      assert((await p.locator('#ex-list').innerText()).includes('기록 없음'), '안 쓴 종목에 "기록 없음" 표시가 없음');
      assert(await noOverflow(p), '종목 탭이 가로로 넘침');
      await shot(p, 'exercises-folds');
    });
    await check('최근 사용순: 마지막으로 한 종목부터, 선택은 다음에도 유지', async () => {
      await p.click('[data-a="ex-sort"][data-v="recent"]'); await p.waitForTimeout(150);
      const n = await names();
      eq(n.slice(0, 3), ['런닝머신', '스쿼트', '플랭크'], '맨 위 세 종목(어제 한 운동)');
      eq(await p.evaluate(() => localStorage.getItem('el-ex-sort')), 'recent', '저장된 정렬');
      await p.reload(); await p.waitForTimeout(400); await tab(p, 'exercises');
      eq(await p.locator('[data-a="ex-sort"].on').getAttribute('data-v'), 'recent', '새로고침 뒤 정렬');
      await p.click('[data-a="ex-sort"][data-v="muscle"]'); await p.waitForTimeout(150);
    });
    await check('검색하면 접힌 종목까지 한 목록으로', async () => {
      await p.fill('#ex-q', '로우'); await p.waitForTimeout(200);
      eq((await names()).sort(), ['바벨로우', '원암 덤벨로우'], '검색 결과');
      await p.fill('#ex-q', ''); await p.waitForTimeout(200);
    });
    await check('횟수별 최고 기록: 기본은 지금 헬스장, [전체]에서 예전 기록에 \'옛\' 표시', async () => {
      const rows = () => p.evaluate(() => Array.from(document.querySelectorAll('.page.in .rep-row:not(.head)')).map((x) => x.innerText.replace(/\s+/g, ' ').trim()));
      await p.evaluate(() => openExerciseDetail('e1')); await p.waitForTimeout(300);
      eq(await p.locator('.page.in [data-x="rep-gym"].on').getAttribute('data-v'), 'cur', '기본 선택');
      let r = await rows();
      assert(!r.some((x) => x.startsWith('5회')), '지금 헬스장 모드에 예전 5회 기록이 보임: ' + r.join(' / '));
      assert(r.some((x) => x.startsWith('12회 60kg')), '지금 헬스장 12회 60kg 기록이 없음: ' + r.join(' / '));
      await p.click('.page.in [data-x="rep-gym"][data-v="all"]'); await p.waitForTimeout(200);
      r = await rows();
      assert(r.some((x) => x.startsWith('5회 70kg') && x.includes('옛')), '전체 모드에 예전 5회 70kg(옛)이 없음: ' + r.join(' / '));
      assert(!r.some((x) => x.startsWith('12회') && x.includes('옛')), '지금 헬스장 기록에 옛 표시가 붙음');
      await shot(p, 'rep-records');
      await p.evaluate(() => closePage()); await p.waitForTimeout(300);
      await p.evaluate(() => openExerciseDetail('e9')); await p.waitForTimeout(300);
      eq(await p.locator('.page.in [data-x="rep-gym"]').count(), 0, '예전 기록만 있는 종목에 선택 버튼');
      assert((await p.locator('.page.in .rep-card').innerText()).includes('지금 헬스장 기록이 아직 없어'), '예전 기록만 있다는 안내가 없음');
      await p.evaluate(() => closePage()); await p.waitForTimeout(300);
    });
    await check('종목 상세 위쪽 숫자도 [지금 헬스장 | 전체] 기준을 따름', async () => {
      const stats = () => p.locator('.page.in .stat-grid').first().innerText().then((t) => t.replace(/\s+/g, ' '));
      await p.evaluate(() => openExerciseDetail('e1')); await p.waitForTimeout(300);
      const cur = await stats();
      await p.click('.page.in [data-x="rep-gym"][data-v="all"]'); await p.waitForTimeout(200);
      const all = await stats();
      const cnt = (t) => +((t.match(/운동 횟수 (\d+)회/) || [])[1]);
      assert(cnt(all) > cnt(cur), '전체의 운동 횟수가 더 많아야 함: ' + cur + ' / ' + all);
      assert(all.includes('최고 무게 70kg') && !cur.includes('최고 무게 70kg'), '예전 70kg가 기준에 따라 바뀌지 않음: ' + cur + ' / ' + all);
      await p.evaluate(() => closePage()); await p.waitForTimeout(300);
    });
    await check('종목 선택: 무게×횟수 표시 생략, 예전 헬스장·안 쓴 종목은 아래로', async () => {
      await p.evaluate(() => openPicker({ multi: true, onPick: function () {} })); await p.waitForTimeout(300);
      const smalls = await p.locator('.page.in .list-row small').allInnerTexts();
      assert(!smalls.some((x) => x.includes('무게 × 횟수')), '무게 × 횟수가 보임');
      const order = await p.evaluate(() => Array.from(document.querySelectorAll('.page.in .list-row b, .page.in .month-head')).map((x) => x.classList.contains('month-head') ? '|' : x.textContent));
      const cut = order.indexOf('|');
      assert(cut > 0 && order.slice(cut).includes('바벨로우') && order.slice(cut).includes('케이블크로스오버') && !order.slice(0, cut).includes('바벨로우'), '구분이 잘못됨: ' + order.join(','));
      await p.fill('.page.in .search input', '로우'); await p.waitForTimeout(200);
      eq(await p.locator('.page.in .month-head').count(), 0, '검색 중 구분 제목');
      await p.evaluate(() => closePage()); await p.waitForTimeout(300);
    });
    await check('부위별 세트 시트에서 종목을 누르면 종목 상세', async () => {
      await tab(p, 'history');
      await p.click('[data-a="hist-view"][data-v="stats"]'); await p.waitForTimeout(150);
      // 요일에 따라 이번 주 세트가 0인 부위가 있으므로, 세트가 있는 첫 부위를 고른다
      const firstMs = () => p.evaluate(() => Array.from(document.querySelectorAll('[data-a="ms-row"]')).findIndex((b) => !/ 0세트/.test(b.getAttribute('aria-label'))));
      let mi = await firstMs();
      // 월요일 이른 시각처럼 이번 주에 아직 기록이 없으면 지난주로 넘겨서 본다
      if (mi < 0) { await p.evaluate(() => moveWeek(-1)); await p.waitForTimeout(200); mi = await firstMs(); }
      assert(mi >= 0, '이번 주 세트가 있는 부위가 없음');
      const btn = p.locator('[data-a="ms-row"]').nth(mi);
      await btn.click(); await p.waitForTimeout(250);
      const item = p.locator('#sheet-box .sheet-item').first();
      const name = (await item.innerText()).split(' — ')[0].trim();
      await item.click(); await p.waitForTimeout(400);
      eq(await p.locator('.page.in').count(), 1, '종목 상세가 안 열림');
      assert((await p.locator('.page.in .detail-title').innerText()).includes(name), name + ' 상세가 아님');
      await p.evaluate(() => closePage()); await p.waitForTimeout(300);
      await p.click('[data-a="hist-view"][data-v="list"]'); await p.waitForTimeout(100);
    });
    await check('상세 화면 제목 통일(머리엔 종류, 이름은 본문) · 감소는 최고 기록이 떨어질 때만 · 통계 볼륨은 t 단위로 통일', async () => {
      const heads = [];
      for (const [fn, arg, kind] of [['openExerciseDetail', 'e1', '종목'], ['openWorkoutDetail', null, '운동 기록']]) {
        const nm = await p.evaluate(([fn, arg]) => { const id = arg || data.workouts[data.workouts.length - 1].id; window[fn](id); return fn === 'openWorkoutDetail' ? data.workouts.find((w) => w.id === id).name : exName(id); }, [fn, arg]);
        await p.waitForTimeout(450);
        heads.push([(await p.locator('.page.in .page-head').innerText()).trim(), (await p.locator('.page.in .detail-title').innerText()).trim(), kind, nm]);
        await p.evaluate(() => closePage()); await p.waitForTimeout(400);
      }
      heads.forEach(([h, t, kind, nm]) => { eq(h, kind, kind + ' 머리 제목'); eq(t, nm, kind + ' 본문 제목'); });
      const g = await p.evaluate(() => {
        const S = (w, r) => ({ t: 'n', w, r });
        return [compareDays([S(60, 10)], [S(60, 10), S(60, 10), S(60, 8)], 'wr'),   // 일찍 끝냄: 최고 같고 세트만 적음
          compareDays([S(57.5, 8)], [S(60, 10), S(60, 9)], 'wr'),   // 최고가 떨어짐
          compareDays([S(60, 11)], [S(60, 10), S(60, 10)], 'wr'),
          compareDays([{ t: 'n', r: 12 }], [{ t: 'n', r: 12 }, { t: 'n', r: 10 }], 'r')];
      });
      eq(g, ['same', 'down', 'up', 'same'], '성장·유지·감소 판정');
      const tons = await p.evaluate(() => [fmtTon(21910), fmtTon(45524.5), fmtTon(840)]);
      eq(tons, ['21.9t', '45.5t', '840kg'], '톤 표기');
    });
    await check('운동 기록 상세 요약 카드는 2×2', async () => {
      if (!(await p.locator('[data-a="open-workout"]').count())) { await p.evaluate(() => moveWeek(-1)); await p.waitForTimeout(200); }
      await p.locator('[data-a="open-workout"]').first().click(); await p.waitForTimeout(300);
      eq(await p.locator('.page.in .stat-grid.two').count(), 1, 'stat-grid two');
      await p.evaluate(() => closePage()); await p.waitForTimeout(300);
    });
    await check('지우기 확인 문구: 기기 저장이면 백업 안내', async () => {
      await tab(p, 'settings');
      await p.click('[data-a="wipe"]'); await p.waitForTimeout(250);
      assert((await p.locator('#sheet-box').innerText()).includes('백업'), '백업 안내가 없음');
      await p.evaluate(() => hideSheet()); await p.waitForTimeout(250);
    });
    await ctx.close();
    {
      const { ctx, p } = await newPage(browser, fixture, { label: '360' });
      page = p;
      await p.setViewportSize({ width: 360, height: 760 });
      await check('360px: 다음 목표 줄이 잘리지 않고, 날짜 칸이 날짜를 다 보여줌', async () => {
        await p.locator('.card.routine', { has: p.locator('.card-head b', { hasText: 'A · 상체' }) }).locator('[data-a="start-routine"]').click();
        await p.waitForTimeout(400);
        const clip = await p.evaluate(() => Array.from(document.querySelectorAll('.page.in .goal-line > span')).filter((x) => x.scrollWidth > x.clientWidth + 1).map((x) => x.textContent));
        eq(clip, [], '잘린 목표 줄');
        assert((await p.locator('.page.in .goal-line').allInnerTexts()).some((x) => x.includes('다음 62.5kg × 8회')), '목표 문구가 없음');
        assert(await noOverflow(p), '가로로 넘침');
        await shot(p, 'live-360');
        await p.evaluate(() => { active = null; }); await p.reload(); await p.waitForTimeout(400);
        await p.evaluate(() => openEditor('edit', null, {})); await p.waitForTimeout(300);
        const w = await p.evaluate(() => { const i = document.querySelector('.page.in input[type="date"]'); const cs = getComputedStyle(i); return i.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight); });
        assert(w >= 104, '날짜 칸 글자 영역이 좁음: ' + w + 'px');
        assert(await noOverflow(p), '편집 화면이 가로로 넘침');
        await shot(p, 'editor-360');
      });
      await ctx.close();
    }
  }

  // ===== 데이터 =====
  if (FIX) {
    console.log('\n[데이터]');
    const { ctx, p } = await newPage(browser, fixture, { label: '데이터' });
    page = p;
    await check('통계 교차검증: 운동별 볼륨·PR 수, 주별 부위 세트를 앱 코드 없이 규칙만으로 다시 계산해 대조 (워밍업 제외·한쪽 종목 ×2·무게 PR)', async () => {
      // 규칙 (앱 코드를 보지 않고 여기서 따로 계산):
      //  볼륨 = 본세트(t≠'w') 무게×횟수 합, 한쪽 종목(uni)은 ×2 · PR = 이 운동 전까지 그 종목 최고 점수(무게형은 e1RM=w(1+r/30), r=1이면 w)나
      //  최고 무게를 넘는 본세트 (운동 안에서도 갱신) · 부위 세트 = 그 주(월요일 0시~) 본세트 수, 유산소 제외
      const d = JSON.parse(JSON.stringify(fixture)), ex = {}; d.exercises.forEach((e) => { ex[e.id] = e; });
      const work = (s) => s.t !== 'w';
      const vol = (w) => w.exercises.reduce((a, b) => a + b.sets.filter(work).reduce((x, s) => x + (s.w || 0) * (s.r || 0), 0) * (ex[b.exId] && ex[b.exId].uni ? 2 : 1), 0);
      const e1 = (w, r) => (w > 0 && r > 0 ? (r === 1 ? w : w * (1 + r / 30)) : 0);
      const score = (s, ty) => (!work(s) ? 0 : ty === 'wr' ? e1(s.w || 0, s.r || 0) : ty === 'r' ? s.r || 0 : ty === 't' ? s.s || 0 : ty === 'dt' ? s.d || s.s || 0 : 0);
      const prs = (w) => {
        let n = 0;
        w.exercises.forEach((b) => {
          const ty = ex[b.exId] ? ex[b.exId].type : 'wr'; let hs = 0, hw = 0;
          d.workouts.forEach((o) => { if (o.id === w.id || o.start >= w.start) return; o.exercises.forEach((bb) => { if (bb.exId !== b.exId) return; bb.sets.filter(work).forEach((s) => { hs = Math.max(hs, score(s, ty)); if (ty === 'wr' || ty === 'r') hw = Math.max(hw, s.w || 0); }); }); });
          if (!hs) return;
          b.sets.filter(work).forEach((s) => { const sc = score(s, ty); if (sc > hs || ((ty === 'wr' || ty === 'r') && (s.w || 0) > hw)) n++; hs = Math.max(hs, sc); if (ty === 'wr' || ty === 'r') hw = Math.max(hw, s.w || 0); });
        });
        return n;
      };
      const app = await p.evaluate(() => data.workouts.map((w) => ({ id: w.id, vol: workoutVolume(w), pr: workoutPRs(w).count, start: w.start, wk: weekStart(w.start) })));
      let checked = 0, uniSeen = false, warmSeen = false, prSeen = 0;
      app.forEach((a) => {
        const w = d.workouts.find((x) => x.id === a.id);
        eq(Math.round(a.vol * 100), Math.round(vol(w) * 100), a.id + ' 볼륨');
        eq(a.pr, prs(w), a.id + ' PR 수');
        if (w.exercises.some((b) => ex[b.exId] && ex[b.exId].uni)) uniSeen = true;
        if (w.exercises.some((b) => b.sets.some((s) => s.t === 'w'))) warmSeen = true;
        prSeen += a.pr; checked++;
      });
      assert(uniSeen && warmSeen && prSeen > 0, '가상 기록에 한쪽 종목·워밍업·PR이 있어야 의미 있음');
      // 주별 부위 세트 (앱이 쓰는 주 시작 = 그 시간대의 월요일 0시)
      const weeks = [...new Set(app.map((a) => a.wk))];
      for (const wk of weeks) {
        const mine = {};
        d.workouts.forEach((w) => { if (app.find((a) => a.id === w.id).wk !== wk) return; w.exercises.forEach((b) => { const e = ex[b.exId]; if (!e || e.muscle === '유산소') return; const n = b.sets.filter(work).length; if (n) mine[e.muscle] = (mine[e.muscle] || 0) + n; }); });
        const got = await p.evaluate((wk) => { const m = weekMuscleSets(wk), o = {}; Object.keys(m).forEach((k) => { o[k] = m[k].n; }); return o; }, wk);
        eq(JSON.stringify(Object.keys(got).sort().map((k) => [k, got[k]])), JSON.stringify(Object.keys(mine).sort().map((k) => [k, mine[k]])), '주 ' + new Date(wk).toISOString().slice(0, 10) + ' 부위 세트');
      }
      assert(checked === d.workouts.length, '운동 수');
      // 무게만 늘고 e1RM은 낮은 세트도 PR (가상 기록엔 이런 경우가 없어 작은 기록으로 따로)
      const mini = await p.evaluate(() => {
        const save0 = data; const t = Date.UTC(2026, 5, 1);
        data = normalize({ exercises: [{ id: 'x1', name: 'X', muscle: '가슴', type: 'wr' }], workouts: [
          { id: 'm1', start: t, exercises: [{ exId: 'x1', sets: [{ w: 100, r: 8 }] }] },
          { id: 'm2', start: t + 86400000 * 3, exercises: [{ exId: 'x1', sets: [{ w: 105, r: 3 }, { w: 90, r: 8 }] }] }] });
        const r = workoutPRs(data.workouts[1]).count; data = save0; return r;
      });
      eq(mini, 1, '무게만 늘어난 세트 PR');
    });
    await check('통계 요약 카드가 주간 막대에서 고른 주를 따름', async () => {
      await tab(p, 'history');
      await p.click('[data-a="hist-view"][data-v="stats"]'); await p.waitForTimeout(150);
      const card = () => p.locator('#view .stat-grid').first().innerText().then((t) => t.replace(/\s+/g, ' '));
      const expect = (back) => p.evaluate((back) => {
        const ws = weekStart(Date.now()) - back * 7 * 86400000, we = ws + 7 * 86400000;
        return data.workouts.filter((w) => w.start >= ws && w.start < we).length;
      }, back);
      const now = await card();
      assert(now.includes('이번 주 운동 ' + await expect(0) + '회'), '이번 주: ' + now);
      for (const back of [1, 2]) {
        await p.click('[data-a="wk-prev"]'); await p.waitForTimeout(150);
        const t = await card();
        assert(t.includes('그 주 운동 ' + await expect(back) + '회'), back + '주 전 요약이 안 바뀜: ' + t);
      }
      await p.click('[data-a="wk-now"]'); await p.waitForTimeout(150);
      assert((await card()).includes('이번 주 운동'), '이번 주로 돌아오지 않음');
      await p.click('[data-a="hist-view"][data-v="list"]'); await p.waitForTimeout(100);
    });
    await check('기록 달력: 첫 주·마지막 주를 앞뒤 달 날짜로 채우고, 눌러서 그날 기록 보기', async () => {
      await tab(p, 'history');
      const r = await p.evaluate(() => {
        // 1일이 월요일이 아닌 달(오늘부터 거꾸로)을 골라, 첫 칸(지난달 날짜)에 운동 하나를 넣는다
        const d = new Date(); d.setDate(1);
        while (d.getDay() === 1) d.setMonth(d.getMonth() - 1);
        const first = (d.getDay() + 6) % 7, cell0 = new Date(d.getFullYear(), d.getMonth(), 1 - first, 12);
        const w = JSON.parse(JSON.stringify(sortedWorkouts()[0]));
        w.id = 'cal-test'; w.name = '달력 점검'; w.end = cell0.getTime() + (w.end - w.start); w.start = cell0.getTime();
        data.workouts.push(w);
        calMonth = new Date(d); histDay = null; refreshTab();
        const btns = Array.from(document.querySelectorAll('[data-a="cal-day"]'));
        const last = new Date(d.getFullYear(), d.getMonth() + 1, 0);
        return { key: fmtDate(cell0), n: btns.length, firstD: btns[0].getAttribute('data-d'), lastD: btns[btns.length - 1].getAttribute('data-d'),
          lastDow: (last.getDay() + 6) % 7, monthLast: fmtDate(last), cls: btns[0].className };
      });
      eq(r.n % 7, 0, '칸 수가 7의 배수');
      eq(r.firstD, r.key, '첫 칸이 지난달 날짜');
      assert(r.cls.includes('out') && r.cls.includes('has'), '지난달 운동한 날 표시: ' + r.cls);
      if (r.lastDow < 6) assert(r.lastD > r.monthLast, '마지막 주가 다음 달 날짜로 채워지지 않음: ' + r.lastD);
      else eq(r.lastD, r.monthLast, '마지막 칸');
      await p.click('[data-a="cal-day"][data-d="' + r.key + '"]'); await p.waitForTimeout(200);
      assert((await p.locator('#view').innerText()).includes('달력 점검'), '지난달 날짜를 눌러도 그날 기록이 안 보임');
      await shot(p, 'calendar-spill');
      await p.evaluate(() => { data.workouts = data.workouts.filter((w) => w.id !== 'cal-test'); histDay = null; calMonth = new Date(); calMonth.setDate(1); refreshTab(); });
    });
    await check('선택 필드(uni·ss·m·arch)는 값이 있을 때만 저장', async () => {
      await p.evaluate(() => { data.settings.rest = 95; save(); });
      const d = JSON.parse(await p.evaluate(() => localStorage.getItem('exercise-log-v1')));
      eq(d.exercises.filter((e) => 'uni' in e).map((e) => e.id), ['e6'], 'uni');
      const blocks = d.workouts.concat(d.routines).flatMap((w) => w.exercises);
      assert(blocks.every((b) => !('ss' in b) || b.ss), '빈 ss가 저장됨');
      assert(blocks.flatMap((b) => b.sets).every((s) => !('m' in s) || s.m), '빈 세트 메모(m)가 저장됨');
      assert(d.routines.every((r) => !('arch' in r)), '보관 안 한 루틴에 arch가 저장됨');
      assert(blocks.flatMap((b) => b.sets).every((s) => !('done' in s) && !('pr' in s)), '화면용 값(done/pr)이 저장됨');
    });
    await check('합치기(mergeSync): 나중에 고친 쪽 우선, 삭제 기록 반영, 쓰는 종목은 살림', async () => {
      const r = await p.evaluate(() => {
        const a = normalize(JSON.parse(JSON.stringify(data))), b = normalize(JSON.parse(JSON.stringify(data)));
        a.routines[0].name = '이 기기'; a.routines[0].u = 100;
        b.routines[0].name = '다른 기기'; b.routines[0].u = 200;
        b.routines = b.routines.filter((x) => x.id !== 'rC'); b.deleted.rC = Date.now();
        a.exercises = a.exercises.filter((x) => x.id !== 'e1'); a.deleted.e1 = Date.now();
        const m = mergeSync(a, b);
        return { name: m.routines[0].name, hasC: m.routines.some((x) => x.id === 'rC'), hasE1: m.exercises.some((x) => x.id === 'e1') };
      });
      eq(r, { name: '다른 기기', hasC: false, hasE1: true }, '합친 결과');
    });
    await ctx.close();
  }

  // ===== 동기화 =====
  if (FIX) {
    console.log('\n[GitHub 동기화 (가짜 서버)]');
    await check('연속 저장 중 두 번째 업로드가 실패해도 변경이 남음 (대기 표시·사본 유지)', async () => {
      const { ctx, p, gh } = await newPage(browser, fixture, { github: { delay: 500, failAfter: 1 }, label: '동기화1' });
      page = p;
      await p.evaluate(() => { data.routines[0].name = '첫째'; save(); setTimeout(() => { data.routines[0].name = '둘째'; save(); }, 80); });
      await p.waitForTimeout(2500);
      const st = await p.evaluate(() => ({ pending: store.hasPending(), chip: !document.getElementById('sync-chip').hidden, cache: JSON.parse(localStorage.getItem('el-github-cache')).routines[0].name }));
      eq(st, { pending: true, chip: true, cache: '둘째' }, '실패 뒤 상태');
      eq(JSON.parse(gh.file).routines[0].name, '첫째', '서버에는 첫 저장만');
      await ctx.close();
    });
    await check('3연속 저장 + 다른 기기 변경(409) → 최종본 업로드, 다른 기기 기록 보존', async () => {
      const { ctx, p, gh } = await newPage(browser, fixture, { github: { delay: 300 }, label: '동기화2' });
      page = p;
      const o = JSON.parse(gh.file);
      const w = JSON.parse(JSON.stringify(o.workouts[0])); w.id = 'other-device'; w.u = Date.now(); o.workouts.push(w);
      gh.file = JSON.stringify(o); gh.sha = 'sX';
      await p.evaluate(() => { data.routines[0].name = 'A'; save(); setTimeout(() => { data.routines[0].name = 'B'; save(); }, 40); setTimeout(() => { data.routines[1].name = 'C'; save(); }, 80); });
      await p.waitForTimeout(3500);
      const f = JSON.parse(gh.file);
      eq([f.routines[0].name, f.routines[1].name, f.workouts.some((x) => x.id === 'other-device')], ['B', 'C', true], '서버 최종본');
      eq(await p.evaluate(() => ({ mem: data.workouts.some((x) => x.id === 'other-device'), pending: store.hasPending() })), { mem: true, pending: false }, '화면 데이터·대기');
      assert(gh.puts <= 4, '업로드가 너무 많음: ' + gh.puts + '회');
      await ctx.close();
    });

    await check('예전 버전: 지운 운동 되살리기 (설정 > 데이터, GitHub 연결 때만)', async () => {
      const { ctx, p, gh } = await newPage(browser, fixture, { github: {}, label: '버전1' });
      page = p;
      const victim = await p.evaluate(() => { const w = sortedWorkouts()[0]; data.workouts = data.workouts.filter((x) => x !== w); save(); return w.id; });
      await p.waitForTimeout(600);
      assert(!JSON.parse(gh.file).workouts.some((x) => x.id === victim), '서버에서 안 지워짐');
      await tab(p, 'settings');
      await p.click('[data-a="versions"]'); await p.waitForTimeout(500);
      eq(await p.locator('.page.in .ver-row').count(), 2, '버전 수');
      await shot(p, 'versions');
      await p.locator('.page.in .ver-row').nth(1).click(); await p.waitForTimeout(500);
      const txt = await p.locator('.page.in').last().innerText();
      assert(txt.includes('운동 1개가 이 버전에만'), '차이 설명이 없음: ' + txt.slice(0, 200));
      await shot(p, 'version-detail');
      await p.click('.page.in [data-z="revive"]'); await p.waitForTimeout(800);
      eq(await p.locator('.page.in').count(), 0, '되살린 뒤 화면이 닫히지 않음');
      eq(await p.evaluate((id) => data.workouts.some((x) => x.id === id) && !data.deleted[id], victim), true, '화면 데이터에 되살아남');
      assert(JSON.parse(gh.file).workouts.some((x) => x.id === victim), '서버에 되살아나지 않음');
      eq(await p.evaluate(() => store.hasPending()), false, '대기');
      await p.click('[data-a="wipe"]'); await p.waitForTimeout(250);
      assert((await p.locator('#sheet-box').innerText()).includes('예전 버전에서 되돌리기'), 'GitHub 지우기 문구에 되돌리기 안내가 없음');
      await p.evaluate(() => hideSheet());
      await ctx.close();
    });
    await check('예전 버전: 전부 되돌리기 → 그 뒤 만든 루틴은 삭제 기록과 함께 빠짐', async () => {
      const { ctx, p, gh } = await newPage(browser, fixture, { github: {}, label: '버전2' });
      page = p;
      await p.evaluate(() => { data.routines.push({ id: 'rNew', name: '새 루틴', fav: false, exercises: [{ exId: 'e1', note: '', rest: null, sets: [{ t: 'n', w: 60, r: 10 }] }] }); data.routines[0].name = '이름 바꿈'; save(); });
      await p.waitForTimeout(600);
      await tab(p, 'settings');
      await p.click('[data-a="versions"]'); await p.waitForTimeout(500);
      await p.locator('.page.in .ver-row').nth(1).click(); await p.waitForTimeout(500);
      await p.click('.page.in [data-z="restore"]'); await p.waitForTimeout(200);
      await p.click('#sheet-box [data-c="1"]'); await p.waitForTimeout(800);
      const f = JSON.parse(gh.file);
      eq([f.routines.some((x) => x.id === 'rNew'), f.routines[0].name, !!f.deleted.rNew], [false, 'A · 상체', true], '서버(새 루틴 없음·이름 원래대로·삭제 기록)');
      eq(await p.evaluate(() => data.workouts.length), fixture.workouts.length, '운동 수 그대로');
      await ctx.close();
    });
    await check('GitHub 기록 파일이 1MB를 넘어도(내용 없이 sha만 옴) 원문으로 읽고 이어서 저장', async () => {
      const { ctx, p, gh } = await newPage(browser, fixture, { github: { bigFile: true }, label: '큰파일' });
      page = p;
      assert(gh.bigReads > 0, '큰 파일 경로를 안 탐');
      eq(await p.evaluate(() => data.workouts.length), fixture.workouts.length, '기록을 못 읽음');
      await p.evaluate(() => { data.settings.rest = 77; save(); }); await p.waitForTimeout(700);
      eq(JSON.parse(gh.file).settings.rest, 77, '저장(sha 맞춰 PUT)이 안 됨');
      await ctx.close();
    });
  }

  // ===== 속도 =====
  console.log('\n[속도]');
  {
    const big = FIX ? makeBig(fixture) : fixture;
    const { ctx, p } = await newPage(browser, big, { label: '속도' });
    page = p;
    await check('기록 ' + big.workouts.length + '회: 탭 전환 300ms·종목 상세 600ms 이내', async () => {
      const ms = await p.evaluate(() => {
        const out = {};
        ['workout', 'history', 'exercises', 'settings'].forEach((t) => { const s = performance.now(); switchTab(t); out[t] = Math.round(performance.now() - s); });
        const s = performance.now(); openExerciseDetail(data.exercises[0].id); out.detail = Math.round(performance.now() - s);
        return out;
      });
      const slow = Object.keys(ms).filter((k) => ms[k] > (k === 'detail' ? 600 : 300));
      assert(!slow.length, '느림: ' + slow.map((k) => k + ' ' + ms[k] + 'ms').join(', '));
    });
    await ctx.close();
  }

  page = null;
  await check('점검 내내 스크립트 오류 없음', async () => { assert(!pageErrors.length, pageErrors.join(' / ')); });

  await browser.close();
  srv.close();
  const fail = results.filter((r) => !r.ok);
  console.log('\n' + (fail.length ? '✗ 실패 ' + fail.length + '개 / 전체 ' + results.length + '개' + ' (실패 화면: tests/out/)' : '✓ 전체 ' + results.length + '개 통과'));
  process.exit(fail.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
