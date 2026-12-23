# res/ 폴더에서 R.java(리소스 번호 표)를 만든다 — 안드로이드 빌드 도구 없이 자바 코드를 컴파일·실행하려고
import os, re, sys
res, out = sys.argv[1], sys.argv[2]
kinds = {}
def add(k, n): kinds.setdefault(k, set()).add(n.replace('.', '_'))
for d in os.listdir(res):
    base = d.split('-')[0]
    for f in os.listdir(os.path.join(res, d)):
        p = os.path.join(res, d, f); name = os.path.splitext(f)[0]
        if base in ('drawable', 'mipmap', 'layout', 'xml', 'raw', 'anim', 'font', 'menu'): add(base, name)
        if f.endswith('.xml'):
            t = open(p, encoding='utf-8').read()
            for i in re.findall(r'@\+id/([A-Za-z0-9_]+)', t): add('id', i)
            if base == 'values':
                for k, n in re.findall(r'<(string|color|dimen|style|bool|integer|array|string-array)\s+name="([^"]+)"', t):
                    add({'string-array': 'array'}.get(k, k), n)
n = 0x7f000001
lines = ['package io.github.pkj999.exerciselog;', 'public final class R {']
for k in sorted(kinds):
    lines.append('  public static final class %s {' % k)
    for nm in sorted(kinds[k]):
        lines.append('    public static final int %s=%d;' % (nm, n)); n += 1
    lines.append('  }')
lines.append('}')
os.makedirs(os.path.dirname(out), exist_ok=True)
open(out, 'w', encoding='utf-8').write('\n'.join(lines) + '\n')
