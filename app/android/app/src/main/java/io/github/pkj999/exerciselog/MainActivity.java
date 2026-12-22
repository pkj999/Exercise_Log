package io.github.pkj999.exerciselog;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(RestTimerPlugin.class);
        registerPlugin(HomePlugin.class);
        registerPlugin(BackupPlugin.class);
        registerPlugin(WorkoutPlugin.class);
        registerPlugin(LocalBackupPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
