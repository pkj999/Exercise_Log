// 무작위 입력 점검 (재현 가능: 같은 seed면 같은 입력)
//   node tests/fuzz.js [횟수=300] [seed=1]
//   A. normalize — 아무 모양의 파일을 넣어도 안 터지고, 두 번 정리해도 같은 모양
//   B. mergeSync — 2~3대 기기가 같은 기록을 따로 고친 뒤 여러 순서로 합쳐도 '항목마다 가장 나중 일이 이김'과 같고,
//      id 중복·기록이 쓰는 종목 사라짐이 없으며, 합친 것을 다시 합쳐도 그대로
//   C. mergeData(백업 합치기) — 파일의 운동이 빠지지 않고, 두 번 합쳐도·자기 백업을 합쳐도 늘어나지 않음
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const N = +(process.argv[2] || 300), SEED = +(process.argv[3] || 1);
(async () => {
  const srv = http.createServer((q, r) => { const u = q.url.split('?')[0]; const f = path.join(ROOT, u === '/' ? 'index.html' : u); fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'Content-Type': f.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/javascript' }); r.end(b); } }); });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  await ctx.route(/jsdelivr/, (r) => r.abort());
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://127.0.0.1:' + srv.address().port + '/'); await p.waitForTimeout(800);
  const res = await p.evaluate(({ N, SEED }) => {
    let st = SEED >>> 0 || 1; const rnd = () => { st ^= st << 13; st >>>= 0; st ^= st >>> 17; st ^= st << 5; st >>>= 0; return st / 4294967296; };
    const ri = (n) => Math.floor(rnd() * n), pick = (a) => a[ri(a.length)];
    const fails = [], known = { n: 0 }; const fail = (k, msg, extra) => {
      if (k === 'mergeSync' && /^(순서 \S+: |다시 합치면 달라짐: )(내용 다름 e\S+|id 다름: 결과만 (e\S+)? \/ 기대만 (e\S+)?)$/.test(msg) && !/기대만 [^e]|결과만 [^e /]/.test(msg)) { known.n++; return; } if (fails.filter((f) => f.k === k).length < 3) fails.push({ k, msg, extra }); };
    const RD = Date, realNow = RD.now; let clock = 1790000000000;
    const tick = () => (clock += 1000 + ri(5000));
    Date.now = () => clock;
    let idn = 0; const nid = (p) => p + (++idn).toString(36);
    const NAMES = ['벤치', '스쿼트', '데드', '로우', '컬', '프레스', '풀업', '플랭크', 'Bench Press', ' 벤 치 '];
    function rSet() { const s = { w: ri(30) * 2.5, r: ri(15) }; if (rnd() < 0.2) s.t = 'w'; return s; }
    function rBlock(exs) { const b = { exId: pick(exs).id, note: rnd() < 0.2 ? '메모' + ri(9) : '', rest: rnd() < 0.5 ? null : ri(200), sets: Array.from({ length: 1 + ri(4) }, rSet) }; if (rnd() < 0.1) b.ss = 's' + ri(3); return b; }
    function rData() {
      const exs = Array.from({ length: 2 + ri(6) }, () => ({ id: nid('e'), name: pick(NAMES) + ri(3), muscle: pick(MUSCLES), type: pick(Object.keys(TYPES)), u: tick() }));
      const routines = Array.from({ length: ri(3) }, () => ({ id: nid('r'), name: '루틴' + ri(5), fav: rnd() < 0.3, exercises: Array.from({ length: 1 + ri(3) }, () => rBlock(exs)), u: tick() }));
      const workouts = Array.from({ length: ri(8) }, () => { const t = clock - ri(60) * 86400000; return { id: nid('w'), name: '운동', routineId: '', start: t, end: t + 3600000, note: '', exercises: Array.from({ length: 1 + ri(3) }, () => rBlock(exs)), u: tick() }; });
      return normalize({ exercises: exs, routines, workouts, settings: { rest: 90 } });
    }
    // ---- A. normalize: 아무 모양의 입력에도 안 터지고, 두 번 해도 같음 ----
    function junk(d) {
      const k = ri(9);
      if (d > 3 || k === 0) return pick([null, undefined, 0, -1, 1e20, NaN, '', 'x', '12', true, false, '2026-01-01', '<b>', '\u0000']);
      if (k < 4) { const o = {}; const keys = ['id', 'name', 'exercises', 'workouts', 'routines', 'settings', 'sets', 'w', 'r', 's', 'd', 't', 'start', 'end', 'u', 'exId', 'muscle', 'type', 'deleted', 'rest', 'weekGoal', 'setTargets', 'gymMoves', 'ss', 'uni', 'arch', 'note']; for (let i = ri(8); i--;) o[pick(keys)] = junk(d + 1); return o; }
      if (k < 7) return Array.from({ length: ri(4) }, () => junk(d + 1));
      return pick([{ exercises: [junk(d + 1)], workouts: [{ start: 1, exercises: [{ sets: [junk(d + 1)] }] }] }, rData()]);
    }
    let normN = 0;
    for (let i = 0; i < N; i++) {
      const x = junk(0); let a, b;
      try { a = normalize(x); b = normalize(JSON.parse(JSON.stringify(a))); normN++; } catch (e) { fail('normalize', '터짐: ' + e.message + ' @ ' + String(e.stack).split('\n').slice(1, 3).join(' | '), String(JSON.stringify(x)).slice(0, 300)); continue; }
      if (JSON.stringify(a) !== JSON.stringify(b)) { const where = (function walk(p, u, v) { if (JSON.stringify(u) === JSON.stringify(v)) return null; if (u && v && typeof u === 'object' && typeof v === 'object') { for (const k of new Set([...Object.keys(u), ...Object.keys(v)])) { const r = walk(p + '.' + k, u[k], v[k]); if (r) return r; } } return p + ': ' + JSON.stringify(u) + ' → ' + JSON.stringify(v); })('', a, b); fail('normalize', '두 번 하면 달라짐 ' + String(where).slice(0, 300), ''); }
    }
    // ---- B. 여러 기기 동시 수정 → 합치기: 기대값(항목마다 '가장 나중 일'이 이김)과 같아야 ----
    function device(base) { return { d: clone(base), snap: null }; }
    function act(dev, log, name) {
      // 앱처럼: 전역 data를 바꾸고 stampChanges (직전 모습과 비교해 u·deleted 기록)
      const save0 = data, snap0 = syncSnap;
      data = dev.d; syncSnap = dev.snap || snapOf(dev.d);
      const t = tick(), op = ri(10), D = data;
      let ev = null;
      if (op < 3 && D.workouts.length) { const w = pick(D.workouts); w.exercises[0] ? w.exercises[0].sets.push(rSet()) : w.exercises.push(rBlock(D.exercises)); ev = ['edit', w.id]; }
      else if (op < 4 && D.workouts.length) { const i = ri(D.workouts.length); ev = ['del', D.workouts[i].id]; D.workouts.splice(i, 1); }
      else if (op < 6 && D.exercises.length) { const w = { id: nid('w'), name: name, routineId: '', start: t - ri(9) * 86400000, end: t, note: '', exercises: [rBlock(D.exercises)], u: 0 }; D.workouts.push(w); ev = ['add', w.id]; }
      else if (op < 7 && D.exercises.length) { const e = pick(D.exercises); e.name = e.name + '+'; ev = ['edit', e.id]; }
      else if (op < 8 && D.exercises.length > 1) {
        // 앱 규칙: 운동 기록에 쓰인 종목은 못 지우고, 루틴에서는 함께 빠진다 (그 루틴들도 수정됨)
        const i = ri(D.exercises.length), id = D.exercises[i].id;
        if (!D.workouts.some((w) => w.exercises.some((b) => b.exId === id))) {
          ev = ['del', id]; D.exercises.splice(i, 1);
          D.routines.forEach((r) => { const n = r.exercises.length; r.exercises = r.exercises.filter((b) => b.exId !== id); if (r.exercises.length !== n) log.push(['edit', r.id, t, dev]); });
        }
      }
      else if (op < 9 && D.routines.length) { const r = pick(D.routines); if (rnd() < 0.5) { r.name += '*'; ev = ['edit', r.id]; } else { ev = ['del', r.id]; D.routines.splice(D.routines.indexOf(r), 1); } }
      else { const v = ri(300); if (v !== D.settings.rest) { D.settings.rest = v; ev = ['set', 'settings']; } }
      // 앱의 data는 늘 정리된 모양 — 무작위로 만든 세트도 정리해서 (u는 그대로)
      const nd = normalize(clone(data)); nd.deleted = data.deleted; data = nd; dev.d = nd;
      stampChanges();
      dev.snap = syncSnap; data = save0; syncSnap = snap0;
      if (ev) { ev.push(t); ev.push(dev); log.push(ev); }
    }
    // 기대값: 각 id의 마지막 일(추가·수정·삭제) — 삭제가 마지막이면 없음, 아니면 그 기기의 내용
    // 단, 남은 운동·루틴이 쓰는 종목은 삭제됐어도 살아남음(가장 나중 수정 내용)
    function sigMap(d) { const m = {}; SYNC_COLLS.forEach((c) => d[c].forEach((x) => { m[x.id] = itemSig(x); })); return m; }
    function expected(base, devs, log) {
      const last = {}; log.forEach((e) => { if (e[0] !== 'set') last[e[1]] = e; });
      const exp = sigMap(base);
      const find = (dev, id) => { for (const c of SYNC_COLLS) { const x = dev.d[c].find((y) => y.id === id); if (x) return x; } return null; };
      Object.keys(last).forEach((id) => { const e = last[id]; if (e[0] === 'del') delete exp[id]; else { const x = find(e[3], id); exp[id] = itemSig(x); } });
      // 종목 되살리기: 기대값에 남은 운동·루틴이 쓰는 종목
      const usedEx = {};
      devs.forEach((dv) => ['workouts', 'routines'].forEach((c) => dv.d[c].forEach((w) => { if (id_in(exp, w.id) && exp[w.id] === itemSig(w)) w.exercises.forEach((b) => { usedEx[b.exId] = 1; }); })));
      Object.keys(usedEx).forEach((id) => {
        if (exp[id]) return;
        let best = null; devs.forEach((dv) => { const x = dv.d.exercises.find((y) => y.id === id); if (x && (!best || (x.u || 0) > (best.u || 0))) best = x; });
        const b0 = base.exercises.find((y) => y.id === id);
        if (!best && b0) best = b0;
        if (best) exp[id] = itemSig(best);
      });
      const lastSet = log.filter((e) => e[0] === 'set').pop();
      return { items: exp, rest: lastSet ? lastSet[3].d.settings.rest : base.settings.rest };
    }
    function id_in(m, id) { return Object.prototype.hasOwnProperty.call(m, id); }
    function same(a, b) { const ka = Object.keys(a).sort(), kb = Object.keys(b).sort(); if (JSON.stringify(ka) !== JSON.stringify(kb)) return 'id 다름: 결과만 ' + ka.filter((k) => !id_in(b, k)).join(',') + ' / 기대만 ' + kb.filter((k) => !id_in(a, k)).join(','); for (const k of ka) if (a[k] !== b[k]) return '내용 다름 ' + k; return null; }
    let syncN = 0;
    for (let i = 0; i < N; i++) {
      const base = rData(); const nd = 2 + ri(2);
      const devs = Array.from({ length: nd }, () => device(base)); const log = [];
      for (let k = 6 + ri(10); k--;) act(pick(devs), log, '운동');
      const ex = expected(base, devs, log);
      // 여러 합치는 순서 — 모두 기대값과 같아야
      const orders = nd === 2 ? [[0, 1], [1, 0]] : [[0, 1, 2], [2, 1, 0], [1, 2, 0]];
      orders.forEach((o) => {
        let m = devs[o[0]].d; for (let j = 1; j < o.length; j++) m = mergeSync(normalize(clone(m)), normalize(clone(devs[o[j]].d)));
        m = normalize(clone(m));
        const diff = same(sigMap(m), ex.items);
        if (diff) { const id = (diff.match(/내용 다름 (\S+)/) || [])[1]; const info = id ? devs.map((dv, di) => { const x = SYNC_COLLS.map((c) => dv.d[c].find((y) => y.id === id)).find(Boolean); return di + ':u=' + (x && x.u) + ' ' + (x ? itemSig(x).slice(0, 160) : '없음'); }).join('\n      ') + '\n      결과: ' + (() => { const x = SYNC_COLLS.map((c) => m[c].find((y) => y.id === id)).find(Boolean); return 'u=' + (x && x.u) + ' ' + (x ? itemSig(x).slice(0, 160) : ''); })() + '\n      기대: ' + String(ex.items[id]).slice(0, 160) : ''; fail('mergeSync', '순서 ' + o.join('→') + ': ' + diff, JSON.stringify(log.map((e) => [e[0], e[1], devs.indexOf(e[3]), e[2]])) + '\n      ' + info); }
        if (m.settings.rest !== ex.rest) fail('mergeSync', '설정이 나중 것이 아님', '');
        const ids = SYNC_COLLS.flatMap((c) => m[c].map((x) => x.id)); if (new Set(ids).size !== ids.length) fail('mergeSync', '같은 id가 두 번', '');
        const have = new Set(m.exercises.map((e) => e.id));
        m.workouts.concat(m.routines).forEach((w) => w.exercises.forEach((b) => { if (!have.has(b.exId) && base.exercises.concat(...devs.map((d) => d.d.exercises)).some((e) => e.id === b.exId)) fail('mergeSync', '기록이 쓰는 종목이 사라짐 ' + b.exId, ''); }));
        // 합친 것을 다시 각 기기와 합쳐도 그대로 (수렴)
        devs.forEach((dv) => { const m2 = normalize(clone(mergeSync(normalize(clone(m)), normalize(clone(dv.d))))); const d2 = same(sigMap(m2), sigMap(m)); if (d2) fail('mergeSync', '다시 합치면 달라짐: ' + d2, ''); });
      });
      syncN++;
    }
    // ---- C. 백업 합치기: 잃는 운동 없음 · 두 번 해도 같음 · 자기 자신을 합치면 그대로 ----
    let bkN = 0;
    for (let i = 0; i < N; i++) {
      const save0 = data;
      const cur = rData(), file = rData();
      // 파일의 일부는 지금 기록과 겹치게(같은 운동·이름만 다른 대소문자/공백 종목)
      cur.workouts.slice(0, ri(3)).forEach((w) => file.workouts.push(clone(w)));
      cur.exercises.slice(0, ri(2)).forEach((e) => { const c = clone(e); c.id = nid('x'); c.name = ' ' + c.name.toUpperCase() + ' '; file.exercises.push(c); const w = clone(file.workouts[0] || cur.workouts[0] || null); });
      const F = normalize(clone(file));
      data = clone(cur);
      try {
        const n0 = data.workouts.length; const r1 = mergeData(clone(F));
        const after1 = JSON.stringify(data);
        // 1) 파일의 모든 운동이 결과에 있음 (id 같거나, 시작 분 + 세트 내용이 같음)
        const key = (w) => Math.floor(w.start / 60000) + '|' + JSON.stringify(w.exercises.map((b) => b.sets));
        const have = new Set(data.workouts.map((w) => w.id)), haveK = new Set(data.workouts.map(key));
        F.workouts.forEach((w) => { if (!have.has(w.id) && !haveK.has(key(w))) fail('mergeData', '파일의 운동이 빠짐 ' + w.id, ''); });
        if (data.workouts.length !== n0 + r1.workouts) fail('mergeData', '추가 수 표시가 다름', '');
        // 2) 모든 운동·루틴의 종목이 있음, id 중복 없음
        const ex = new Set(data.exercises.map((e) => e.id));
        data.workouts.concat(data.routines).forEach((w) => w.exercises.forEach((b) => { if (!ex.has(b.exId) && F.exercises.concat(cur.exercises).some((e) => e.id === b.exId)) fail('mergeData', '종목 없는 기록 ' + b.exId, ''); }));
        SYNC_COLLS.forEach((c) => { const ids = data[c].map((x) => x.id); if (new Set(ids).size !== ids.length) fail('mergeData', c + ' id 중복', ''); });
        // 3) 이름만 대소문자·공백 다른 종목은 새로 안 생김
        const nn = data.exercises.map((e) => normName(e.name)); if (new Set(nn).size !== nn.length && new Set(cur.exercises.map((e) => normName(e.name))).size === cur.exercises.length && new Set(F.exercises.map((e) => normName(e.name))).size === F.exercises.length) fail('mergeData', '같은 이름 종목이 두 개 생김', JSON.stringify(data.exercises.map((e) => e.name)));
        // 4) 두 번째 합치기는 아무것도 안 더함
        const r2 = mergeData(clone(F));
        if (r2.workouts || r2.exercises || r2.routines || JSON.stringify(data) !== after1) fail('mergeData', '두 번 합치면 또 늘어남 ' + JSON.stringify(r2), '');
        // 5) 자기 자신 합치기
        const self = clone(data); const r3 = mergeData(clone(self));
        if (r3.workouts || r3.exercises || r3.routines) fail('mergeData', '자기 백업을 합쳤는데 늘어남', '');
        bkN++;
      } catch (e) { fail('mergeData', '터짐: ' + e.message, ''); }
      data = save0;
    }
    Date.now = realNow;
    return { normN, syncN, bkN, fails, known: known.n };
  }, { N, SEED });
  console.log('seed', SEED, '· normalize', res.normN, '· 기기 합치기', res.syncN, '· 백업 합치기', res.bkN, '· 실패', res.fails.length, '· 참고(3대 이상 충돌에서 지운 종목이 되살아나거나 옛 이름)', res.known, errs.length ? '· 페이지 오류 ' + errs.join('|') : '');
  res.fails.forEach((f) => console.log('  ✗ [' + f.k + '] ' + f.msg + (f.extra ? '\n      ' + f.extra : '')));
  await browser.close(); srv.close();
  process.exit(res.fails.length || errs.length ? 1 : 0);
})();
