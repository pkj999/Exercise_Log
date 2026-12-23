// 통계 교차검증 1단계: 앱이 실제로 계산·표시하는 숫자를 뽑는다 (주별 부위 세트·볼륨, 운동별 볼륨·세트·PR, 연속 주, 화면의 부위별 세트)
//   node tests/xval.js 기록파일.json [시간대=Asia/Seoul] [출력=tests/out/xval-app.json]
//   → python3 -I tests/xval_check.py 기록파일.json 시간대 tests/out/xval-app.json  (앱 코드를 보지 않고 규칙만으로 다시 계산해 대조)
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const DATA = fs.readFileSync(process.argv[2], 'utf8');
const TZ = process.argv[3] || 'Asia/Seoul';
(async () => {
  const srv = http.createServer((q, r) => { const u = q.url.split('?')[0]; const f = path.join(ROOT, u === '/' ? 'index.html' : u); fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'Content-Type': f.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/javascript' }); r.end(b); } }); });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ko-KR', timezoneId: TZ });
  await ctx.route(/jsdelivr/, (r) => r.abort());
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript((d) => { if (!localStorage.getItem('exercise-log-v1')) localStorage.setItem('exercise-log-v1', d); }, DATA);
  await p.goto('http://127.0.0.1:' + srv.address().port + '/'); await p.waitForTimeout(1000);
  const out = await p.evaluate(() => {
    const W = 7 * 86400000, r = { weeks: {}, workouts: {}, streak: weekStreak(), e1rmBest: {}, ui: {} };
    const first = Math.min(...data.workouts.map((w) => w.start));
    // 주 목록: 달력 기준으로 7일씩 (서머타임 지역에서도 맞게 setDate)
    let t = weekStart(first); const now = weekStart(Date.now()); const weeks = [];
    while (t <= now) { weeks.push(t); const d = new Date(t); d.setDate(d.getDate() + 7); t = weekStart(d.getTime()); }
    weeks.forEach((ws) => {
      const m = weekMuscleSets(ws), o = {};
      Object.keys(m).forEach((k) => { o[k] = m[k].n; });
      const end = new Date(ws); end.setDate(end.getDate() + 7);
      let vol = 0, n = 0;
      data.workouts.forEach((w) => { if (w.start >= ws && w.start < end.getTime()) { vol += workoutVolume(w); n++; } });
      r.weeks[fmtDate(ws)] = { muscle: o, vol: Math.round(vol * 100) / 100, count: n };
    });
    data.workouts.forEach((w) => { r.workouts[w.id] = { vol: Math.round(workoutVolume(w) * 100) / 100, sets: workoutSetCount(w), pr: workoutPRs(w).count, date: fmtDate(w.start) }; });
    data.exercises.forEach((e) => {
      if (e.type !== 'wr') return; let b = 0;
      data.workouts.forEach((w) => w.exercises.forEach((x) => { if (x.exId === e.id) x.sets.forEach((s) => { if (isWork(s)) b = Math.max(b, e1rm(s.w || 0, s.r || 0)); }); }));
      if (b) r.e1rmBest[e.name] = Math.round(b * 100) / 100;
    });
    r.weekList = weeks.map(fmtDate);
    return r;
  });
  // 화면에 실제로 그려진 값: 통계 화면에서 주마다 부위별 세트·주간 막대
  await p.evaluate(() => { histView = 'stats'; switchTab('history'); }); await p.waitForTimeout(300);
  for (const wk of out.weekList.slice(-12)) {
    const ui = await p.evaluate((wk) => {
      const ws = new Date(wk + 'T00:00:00').getTime();
      weekCursor = ws === weekStart(Date.now()) ? null : ws; refreshTab();
      const rows = {}; document.querySelectorAll('.ms-row').forEach((b) => { const m = /^(\S+) (\d+)세트/.exec(b.getAttribute('aria-label')); if (m) rows[m[1]] = +m[2]; });
      const bars = {}; document.querySelectorAll('[data-a="wk-jump"]').forEach((b) => { bars[fmtDate(+b.dataset.ws)] = b.getAttribute('aria-label'); });
      return { rows, bar: bars[wk] || null };
    }, wk);
    out.ui[wk] = ui;
  }
  out.errs = errs;
  fs.mkdirSync(path.join(ROOT, 'tests/out'), { recursive: true }); fs.writeFileSync(process.argv[4] || path.join(ROOT, 'tests/out/xval-app.json'), JSON.stringify(out, null, 1));
  await browser.close(); srv.close();
  console.log('weeks', out.weekList.length, 'workouts', Object.keys(out.workouts).length, 'errs', errs.length);
})();
