package app.reelcipe.cookbook;

import android.content.Context;
import android.app.ActivityManager;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.PluginCall;
import java.nio.charset.StandardCharsets;
import java.io.File;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Consumer;
import org.json.*;

final class QwenRecipeAi {
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final AtomicBoolean busy = new AtomicBoolean();
    private final QwenModelStore store;
    private final boolean supported;
    private volatile boolean foreground = true, cancelled, closed;
    private volatile String phase = "idle";
    QwenRecipeAi(Context context) {
        store = new QwenModelStore(new File(context.getNoBackupFilesDir(), "qwen"));
        ActivityManager.MemoryInfo memory = new ActivityManager.MemoryInfo();
        ((ActivityManager) context.getSystemService(Context.ACTIVITY_SERVICE)).getMemoryInfo(memory);
        supported = QwenRuntime.supported() && memory.totalMem >= 6L * 1024 * 1024 * 1024;
    }
    private JSObject status() {
        JSObject value = new JSObject();
        value.put("status", !supported ? "unavailable" : phase.equals("downloading") || phase.equals("verifying") ? "downloading" : store.ready() ? "available" : "downloadable");
        value.put("phase", phase); value.put("downloadedBytes", store.downloaded()); value.put("totalBytes", QwenModelStore.SIZE);
        value.put("storedBytes", store.storedBytes());
        value.put("model", "Qwen2.5-1.5B-Instruct Q4_K_M"); value.put("device", Build.MANUFACTURER + " " + Build.MODEL);
        return value;
    }
    void check(PluginCall call) { call.resolve(status()); }
    private interface Operation { JSObject run() throws Exception; }
    private void run(PluginCall call, Operation operation) {
        run(call, operation, true);
    }
    private void run(PluginCall call, Operation operation, boolean needsRuntime) {
        synchronized (this) {
            if (closed || !foreground) { call.reject("Keep Dishweaver open to use Qwen.", "QWEN_INTERRUPTED"); return; }
            if (needsRuntime && !supported) { call.reject("Qwen needs a supported 64-bit phone with at least 6 GB RAM.", "QWEN_UNAVAILABLE"); return; }
            if (!busy.compareAndSet(false, true)) { call.reject("Qwen is already busy. Try again shortly.", "QWEN_BUSY"); return; }
            cancelled = false; if (needsRuntime) QwenRuntime.begin();
            worker.execute(() -> {
                try { JSObject result = operation.run(); if (cancelled || closed || !foreground) throw new CancellationException(); call.resolve(result); }
                catch (Exception | OutOfMemoryError e) {
                    String message = cancelled || !foreground || e instanceof CancellationException ? "Qwen was interrupted. Keep Dishweaver open and try again." : e instanceof OutOfMemoryError ? "Qwen ran out of memory. Close other apps and retry." : e.getMessage();
                    call.reject(message == null ? "Qwen couldn't finish. The original recipe text has been kept." : message, cancelled ? "QWEN_INTERRUPTED" : "QWEN_ERROR");
                } finally { phase = "idle"; busy.set(false); }
            });
        }
    }
    void download(PluginCall call, Consumer<JSObject> progress) {
        run(call, () -> {
            phase = "downloading";
            store.download(() -> cancelled || closed || !foreground, (bytes, stage) -> {
                phase = stage;
                JSObject value = new JSObject(); value.put("downloadedBytes", bytes); value.put("totalBytes", QwenModelStore.SIZE);
                value.put("phase", stage); value.put("complete", stage.equals("ready")); progress.accept(value);
            });
            phase = "idle"; return status();
        });
    }
    void remove(PluginCall call) { run(call, () -> { store.remove(); return status(); }, false); }
    private JSObject generate(String prompt, int tokens) {
        if (!store.ready()) throw new IllegalArgumentException("Download Qwen in Phone AI settings before using it.");
        if (cancelled || !foreground || closed) throw new CancellationException();
        phase = "analyzing";
        byte[] result = QwenRuntime.generate(store.model.getAbsolutePath().getBytes(StandardCharsets.UTF_8), prompt.getBytes(StandardCharsets.UTF_8), tokens);
        JSObject value = new JSObject(); value.put("json", new String(result, StandardCharsets.UTF_8)); return value;
    }
    void analyze(PluginCall call) {
        String source = call.getString("text", ""), ingredients = call.getString("ingredientText", "");
        if (source.trim().isEmpty() || source.length() > 12000 || ingredients.length() > 12000) { call.reject("Qwen accepts source text between 1 and 12,000 characters.", "QWEN_INPUT"); return; }
        if (!ingredients.isEmpty()) {
            String normalized = source.replaceAll("(?U)\\s+", " ").trim();
            String[] lines = ingredients.split("\n", -1);
            if (lines.length > 80) { call.reject("Too many ingredient lines.", "QWEN_INPUT"); return; }
            for (String line : lines) { String text = line.replaceAll("(?U)\\s+", " ").trim(); if (text.isEmpty() || text.length() > 600 || !normalized.contains(text)) { call.reject("Ingredients must match the source text.", "QWEN_INPUT"); return; } }
        }
        run(call, () -> generate(RecipeAiPrompts.recipe(source, ingredients), 1800));
    }
    void sections(PluginCall call) {
        JSONArray lines = call.getArray("segments"); long duration = call.getData().optLong("durationMs", 0);
        if (lines == null || lines.length() < 2 || lines.length() > 120 || lines.toString().length() > 18000) { call.reject("Choose a shorter transcript for Qwen.", "QWEN_INPUT"); return; }
        long last = -1; int characters = 0;
        try {
            for (int i = 0; i < lines.length(); i++) {
                JSONObject line = lines.getJSONObject(i); long start = line.getLong("startMs"); String text = line.getString("text");
                if (start < 0 || start < last || text.trim().isEmpty() || text.length() > 1200) throw new IllegalArgumentException();
                last = start; characters += text.length();
            }
            if (characters > 12000 || duration < last) throw new IllegalArgumentException();
        } catch (Exception e) { call.reject("Qwen needs bounded, ordered transcript lines.", "QWEN_INPUT"); return; }
        run(call, () -> generate(RecipeAiPrompts.sections(lines, duration), 700));
    }
    synchronized void cancel() { cancelled = true; store.cancel(); if (QwenRuntime.supported()) QwenRuntime.cancel(); }
    synchronized void setForeground(boolean active) { foreground = active; if (!active) cancel(); }
    synchronized void close() { closed = true; cancel(); worker.shutdown(); }
}
