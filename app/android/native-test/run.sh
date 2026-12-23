#!/usr/bin/env bash
# 폰 쪽 자바 코드 점검: R.java를 res/에서 만들고 Robolectric 테스트(NativeTest) 실행
set -e
cd "$(dirname "$0")"
rm -rf target/app-src && mkdir -p target/app-src && cp -r ../app/src/main/java/. target/app-src/
for f in MainActivity RestTimerPlugin BackupJob BackupPlugin; do rm -f target/app-src/io/github/pkj999/exerciselog/$f.java; done
python3 gen_r.py ../app/src/main/res target/gen/io/github/pkj999/exerciselog/R.java
LANG=C.UTF-8 LC_ALL=C.UTF-8 mvn -q -B test "$@"
r=$(grep -ho "Tests run: [0-9]*, Failures: [0-9]*, Errors: [0-9]*" target/surefire-reports/*.txt)
echo "폰 쪽 점검: $r"
