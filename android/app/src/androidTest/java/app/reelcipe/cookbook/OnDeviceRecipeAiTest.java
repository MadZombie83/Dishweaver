package app.reelcipe.cookbook;

import android.content.Context;
import androidx.test.core.app.ActivityScenario;
import androidx.test.platform.app.InstrumentationRegistry;
import com.getcapacitor.JSObject;
import com.getcapacitor.PluginCall;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.junit.Test;
import static org.junit.Assert.*;

public class OnDeviceRecipeAiTest {
    private static final class ResultCall extends PluginCall {
        final CountDownLatch done = new CountDownLatch(1);
        volatile JSObject result;
        volatile String error;
        volatile String code;
        ResultCall(String text) { super(null, "LocalCookbook", "test", "analyzeRecipe", options(text)); }
        private static JSObject options(String text) { JSObject value = new JSObject(); value.put("text", text); return value; }
        @Override public void resolve(JSObject value) { result = value; done.countDown(); }
        @Override public void reject(String message, String reason) { error = message; code = reason; done.countDown(); }
    }

    @Test public void actualSdkStatusIsHandledWithoutDownloadingOrInference() throws Exception {
        OnDeviceRecipeAi ai = new OnDeviceRecipeAi();
        try (ActivityScenario<MainActivity> ignored = ActivityScenario.launch(MainActivity.class)) {
            ResultCall call = new ResultCall(""); ai.check(call);
            assertTrue("Phone AI status didn't finish", call.done.await(30, TimeUnit.SECONDS));
            JSObject output = new JSObject();
            if (call.result != null) {
                String status = call.result.getString("status");
                assertTrue(status, java.util.Arrays.asList("available", "downloadable", "downloading", "unavailable").contains(status));
                output.put("result", call.result);
            } else {
                assertNotNull(call.error); assertNotNull(call.code);
                assertTrue(call.code, call.code.startsWith("AI_"));
                output.put("error", call.error); output.put("code", call.code);
            }
            output.put("downloadRequested", false); output.put("inferenceRequested", false);
            Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
            try (FileOutputStream file = new FileOutputStream(new File(context.getExternalFilesDir(null), "phone-ai-check.json"))) { file.write(output.toString(2).getBytes(StandardCharsets.UTF_8)); }
        } finally { ai.close(); }
    }

    @Test public void backgroundInferenceIsRejectedBeforeAccessingTheModel() throws Exception {
        OnDeviceRecipeAi ai = new OnDeviceRecipeAi();
        try {
            ai.setForeground(false);
            ResultCall call = new ResultCall("Ingredients\n1 egg\nInstructions\nCook the egg."); ai.analyze(call);
            assertTrue(call.done.await(1, TimeUnit.SECONDS)); assertEquals("AI_BACKGROUND", call.code); assertNull(call.result);
        } finally { ai.close(); }
    }

    @Test public void oversizedAndEmptyInputAreRejectedWithoutSilentTruncation() throws Exception {
        OnDeviceRecipeAi ai = new OnDeviceRecipeAi();
        try {
            for (String text : new String[] {"   ", String.join("", java.util.Collections.nCopies(12001, "x"))}) {
                ResultCall call = new ResultCall(text); ai.analyze(call);
                assertTrue(call.done.await(1, TimeUnit.SECONDS)); assertEquals("AI_INPUT", call.code); assertNull(call.result);
            }
        } finally { ai.close(); }
    }
}
