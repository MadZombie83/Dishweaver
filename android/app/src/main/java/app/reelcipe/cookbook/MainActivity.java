package app.reelcipe.cookbook;

import com.getcapacitor.BridgeActivity;
import android.os.Bundle;
import androidx.core.splashscreen.SplashScreen;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle state) {
        SplashScreen.installSplashScreen(this);
        registerPlugin(LocalCookbookPlugin.class);
        registerPlugin(OfflineSpeechPlugin.class);
        super.onCreate(state);
    }
}
