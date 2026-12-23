package androidx.test.platform.app;
import android.app.Instrumentation;
import android.os.Bundle;
/** google 저장소가 막혀 있어 Robolectric이 쓰는 부분만 흉내 */
public final class InstrumentationRegistry {
    private static Instrumentation inst; private static Bundle args = new Bundle();
    public static void registerInstance(Instrumentation i, Bundle a) { inst = i; args = a == null ? new Bundle() : a; }
    public static Instrumentation getInstrumentation() { return inst; }
    public static Bundle getArguments() { return args; }
}
