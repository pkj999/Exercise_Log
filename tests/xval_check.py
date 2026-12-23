# 통계 교차검증 2단계: 앱 코드를 보지 않고 규칙만으로 다시 계산해 tests/xval.js 결과와 대조 (불일치 0이면 통과)
# 앱 코드를 보지 않고 "규칙"만으로 다시 계산 (주는 월요일 0시 시작, 워밍업 t=='w' 제외, 유산소 제외, 한쪽 종목 볼륨×2)
import json, sys
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
d = json.load(open(sys.argv[1])); tz = ZoneInfo(sys.argv[2]); app = json.load(open(sys.argv[3]))
ex = {e['id']: e for e in d['exercises']}
def local(ms): return datetime.fromtimestamp(ms / 1000, tz)
def wk(ms):
    t = local(ms); m = (t - timedelta(days=t.weekday())).date(); return m.isoformat()
def work(s): return s.get('t') != 'w'
def vol(w):
    v = 0
    for b in w['exercises']:
        e = ex.get(b['exId']); f = 2 if e and e.get('uni') else 1
        v += sum((s.get('w') or 0) * (s.get('r') or 0) for s in b['sets'] if work(s)) * f
    return v
def e1(w, r): return 0 if not (w > 0 and r > 0) else (w if r == 1 else w * (1 + r / 30))
def score(s, ty):
    if not work(s): return 0
    return {'wr': e1(s.get('w') or 0, s.get('r') or 0), 'r': s.get('r') or 0, 't': s.get('s') or 0, 'dt': s.get('d') or s.get('s') or 0}.get(ty, 0)
bad = []
def cmp(what, a, b):
    if isinstance(a, float) or isinstance(b, float):
        if abs((a or 0) - (b or 0)) > 0.01: bad.append((what, a, b))
    elif a != b: bad.append((what, a, b))
weeks = {}
for w in d['workouts']:
    k = wk(w['start']); W = weeks.setdefault(k, {'muscle': {}, 'vol': 0, 'count': 0})
    W['vol'] += vol(w); W['count'] += 1
    for b in w['exercises']:
        e = ex.get(b['exId'])
        if not e or e.get('muscle') == '유산소': continue
        n = sum(1 for s in b['sets'] if work(s))
        if n: W['muscle'][e['muscle']] = W['muscle'].get(e['muscle'], 0) + n
for k in set(weeks) | {k for k, v in app['weeks'].items() if v['count']}:
    a = app['weeks'].get(k, {'muscle': {}, 'vol': 0, 'count': 0}); m = weeks.get(k, {'muscle': {}, 'vol': 0, 'count': 0})
    cmp(k + ' 운동 수', a['count'], m['count']); cmp(k + ' 볼륨', float(a['vol']), float(round(m['vol'], 2))); cmp(k + ' 부위', a['muscle'], m['muscle'])
# 운동별 볼륨·세트·PR (PR: 이 운동 전까지 그 종목 최고 점수/최고 무게를 넘는 본세트, 운동 안에서도 갱신)
srt = sorted(d['workouts'], key=lambda w: w['start'])
for w in d['workouts']:
    a = app['workouts'][w['id']]
    cmp(w['id'] + ' 볼륨', float(a['vol']), float(round(vol(w), 2)))
    cmp(w['id'] + ' 세트', a['sets'], sum(len(b['sets']) for b in w['exercises']))
    pr = 0
    for b in w['exercises']:
        ty = ex[b['exId']]['type'] if b['exId'] in ex else 'wr'
        hs = hw = 0
        for o in d['workouts']:
            if o['id'] == w['id'] or o['start'] >= w['start']: continue
            for bb in o['exercises']:
                if bb['exId'] != b['exId']: continue
                for s in bb['sets']:
                    if not work(s): continue
                    hs = max(hs, score(s, ty))
                    if ty in ('wr', 'r'): hw = max(hw, s.get('w') or 0)
        if not hs: continue
        for s in b['sets']:
            if not work(s): continue
            sc = score(s, ty)
            if sc > hs or (ty in ('wr', 'r') and (s.get('w') or 0) > hw): pr += 1
            hs = max(hs, sc)
            if ty in ('wr', 'r'): hw = max(hw, s.get('w') or 0)
    cmp(w['id'] + ' PR', a['pr'], pr)
# 연속 주
have = sorted({wk(w['start']) for w in d['workouts']})
now = wk(datetime.now(tz).timestamp() * 1000)
def prev(k): return (datetime.fromisoformat(k) - timedelta(days=7)).date().isoformat()
t = now if now in have else prev(now); cur = 0
while t in have: cur += 1; t = prev(t)
best = run = 0; last = None
for k in have:
    if k > now: continue
    run = run + 1 if last and prev(k) == last else 1; last = k; best = max(best, run)
cmp('연속 주 cur', app['streak']['cur'], cur); cmp('연속 주 best', app['streak']['best'], best)
# 화면에 그려진 부위별 세트 = 계산값
for k, u in app['ui'].items():
    m = weeks.get(k, {'muscle': {}})['muscle']
    for mu, n in u['rows'].items(): cmp(k + ' 화면 ' + mu, n, m.get(mu, 0))
    for mu, n in m.items():
        if mu not in u['rows']: bad.append((k + ' 화면에 없음 ' + mu, None, n))
print('주', len(app['weeks']), '운동', len(d['workouts']), '연속', cur, best, '화면 주', len(app['ui']))
print('불일치', len(bad))
for b in bad[:30]: print(' ', b)
sys.exit(1 if bad else 0)
