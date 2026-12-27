package app.reelcipe.cookbook;

import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.PluginCall;
import com.google.common.util.concurrent.ListenableFuture;
import com.google.mlkit.genai.common.DownloadCallback;
import com.google.mlkit.genai.common.FeatureStatus;
import com.google.mlkit.genai.common.GenAiException;
import com.google.mlkit.genai.prompt.GenerateContentRequest;
import com.google.mlkit.genai.prompt.GenerateContentResponse;
import com.google.mlkit.genai.prompt.Candidate;
import com.google.mlkit.genai.prompt.Generation;
import com.google.mlkit.genai.prompt.TextPart;
import com.google.mlkit.genai.prompt.java.GenerativeModelFutures;
import java.util.concurrent.CancellationException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Consumer;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Gemini Nano recipe analysis through the pinned beta Prompt SDK
 * (com.google.mlkit:genai-prompt:1.0.0-beta4; see docs/SDK-GUARDRAILS.md).
 * SDK or model failures reject with a friendly message and keep the recipe text.
 */
final class OnDeviceRecipeAi {
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final AtomicBoolean busy = new AtomicBoolean(false);
    private volatile boolean foreground = true;
    private volatile boolean closed;
    private volatile boolean cancelled;
    private volatile ListenableFuture<?> pending;
    private GenerativeModelFutures model;

    private interface Operation { JSObject run() throws Exception; }

    private synchronized GenerativeModelFutures model() {
        if (closed || !foreground || cancelled) throw new CancellationException();
        if (model == null) model = GenerativeModelFutures.from(Generation.INSTANCE.getClient());
        return model;
    }

    private <T> T await(ListenableFuture<T> future, int seconds) throws Exception {
        pending = future;
        try {
            if (!foreground || closed || cancelled) throw new CancellationException();
            return future.get(seconds, TimeUnit.SECONDS);
        } finally {
            if (!future.isDone()) future.cancel(true);
            pending = null;
        }
    }

    private void run(PluginCall call, Operation operation) {
        if (closed || !foreground) { call.reject("Keep Dishweaver open to use phone AI.", "AI_BACKGROUND"); return; }
        if (!busy.compareAndSet(false, true)) { call.reject("Phone AI is already busy. Try again shortly.", "AI_BUSY"); return; }
        cancelled = false;
        worker.execute(() -> {
            try {
                JSObject result = operation.run();
                if (!foreground || closed || cancelled) throw new CancellationException();
                call.resolve(result);
            }
            catch (LinkageError error) {
                // A missing or mismatched beta SDK class must not crash the worker or lose source text.
                call.reject("Phone AI isn't available on this phone right now. Your recipe text has been kept.", "AI_SDK_UNAVAILABLE");
            }
            catch (Exception e) {
                Throwable cause = e;
                while (!(cause instanceof GenAiException) && cause.getCause() != null && cause.getCause() != cause) cause = cause.getCause();
                String message = "Phone AI isn't available right now. Your recipe text has been kept.";
                String code = "AI_UNAVAILABLE";
                if (cause instanceof IllegalArgumentException) { message = cause.getMessage(); code = "AI_INPUT"; }
                else if (cause instanceof TimeoutException) { message = "Phone AI timed out. Check its status and try again."; code = "AI_TIMEOUT"; }
                else if (cause instanceof CancellationException || cause instanceof InterruptedException) { message = "Phone AI was interrupted. Keep Dishweaver open and try again."; code = "AI_INTERRUPTED"; }
                else if (cause instanceof GenAiException) {
                    int error = ((GenAiException) cause).getErrorCode();
                    code = "AI_" + error;
                    if (error == GenAiException.ErrorCode.BUSY) message = "Phone AI is busy. Wait a moment and try again.";
                    else if (error == GenAiException.ErrorCode.PER_APP_BATTERY_USE_QUOTA_EXCEEDED) message = "Android's daily phone-AI limit was reached. Try again later.";
                    else if (error == GenAiException.ErrorCode.BACKGROUND_USE_BLOCKED) message = "Keep Dishweaver open to use phone AI.";
                    else if (error == GenAiException.ErrorCode.NOT_ENOUGH_DISK_SPACE) message = "Free some phone storage before downloading the AI model.";
                    else if (error == GenAiException.ErrorCode.NEEDS_SYSTEM_UPDATE || error == GenAiException.ErrorCode.AICORE_INCOMPATIBLE) message = "Update Android and Google AICore, then check phone AI again.";
                }
                call.reject(message, code);
            } finally { busy.set(false); }
        });
    }

    private JSObject status() throws Exception {
        int status = await(model().checkStatus(), 20);
        JSObject result = new JSObject();
        result.put("status", status == FeatureStatus.AVAILABLE ? "available" : status == FeatureStatus.DOWNLOADABLE ? "downloadable" : status == FeatureStatus.DOWNLOADING ? "downloading" : "unavailable");
        result.put("device", Build.MANUFACTURER + " " + Build.MODEL);
        result.put("model", "Gemini Nano");
        return result;
    }

    void check(PluginCall call) { run(call, this::status); }

    void download(PluginCall call, Consumer<JSObject> progress) {
        run(call, () -> {
            int status = await(model().checkStatus(), 20);
            if (status == FeatureStatus.AVAILABLE) return status();
            if (status == FeatureStatus.UNAVAILABLE) throw new IllegalArgumentException("Gemini Nano isn't available on this phone. No cloud service will be used.");
            await(model().download(new DownloadCallback() {
                private long total;
                private long lastUpdate;
                private void send(long downloaded, boolean completed) {
                    if (closed) return;
                    long now = android.os.SystemClock.elapsedRealtime();
                    if (!completed && downloaded > 0 && now - lastUpdate < 250) return;
                    lastUpdate = now;
                    JSObject data = new JSObject(); data.put("totalBytes", total); data.put("downloadedBytes", Math.max(0, downloaded)); data.put("complete", completed);
                    progress.accept(data);
                }
                @Override public void onDownloadStarted(long bytes) { total = Math.max(0, bytes); send(0, false); }
                @Override public void onDownloadProgress(long bytes) { send(bytes, false); }
                @Override public void onDownloadCompleted() { send(total, true); }
            }), 300);
            return status();
        });
    }

    void analyze(PluginCall call) {
        String source = call.getString("text", "");
        if (source.trim().isEmpty() || source.length() > 12000) { call.reject("Phone AI accepts recipe text between 1 and 12,000 characters.", "AI_INPUT"); return; }
        String ingredientText = call.getString("ingredientText", "");
        if (!ingredientText.isEmpty()) {
            String normalizedSource = source.replaceAll("(?U)\\s+", " ").trim();
            String[] lines = ingredientText.split("\n", -1);
            boolean valid = ingredientText.length() <= 12000 && lines.length <= 80;
            for (String line : lines) {
                String normalized = line.replaceAll("(?U)\\s+", " ").trim();
                if (normalized.isEmpty() || normalized.length() > 600 || !normalizedSource.contains(normalized)) valid = false;
            }
            if (!valid) { call.reject("The ingredient list must match the source recipe text.", "AI_INPUT"); return; }
        }
        run(call, () -> {
            if (await(model().checkStatus(), 20) != FeatureStatus.AVAILABLE) throw new IllegalArgumentException("Set up phone AI before analyzing this recipe. No cloud service will be used.");
            String prompt = RecipeAiPrompts.recipe(source, ingredientText);
            GenerateContentRequest.Builder builder = new GenerateContentRequest.Builder(new TextPart(prompt));
            builder.setTemperature(0.1f); builder.setCandidateCount(1); builder.setMaxOutputTokens(1800);
            GenerateContentRequest request = builder.build();
            int limit = await(model().getTokenLimit(), 20);
            int tokens = await(model().countTokens(request), 20).getTotalTokens();
            // Reject oversized input rather than silently discarding late ingredients or instructions.
            if (tokens > 4000 || tokens + 1800 > limit) throw new IllegalArgumentException("This recipe is too long for the phone's AI context. The original text has been kept.");
            GenerateContentResponse response = await(model().generateContent(request), 90);
            if (response.getCandidates().isEmpty()) throw new IllegalArgumentException("Phone AI returned no recipe. The original text has been kept.");
            Candidate candidate = response.getCandidates().get(0);
            if (candidate.getFinishReason() == null || candidate.getFinishReason() != Candidate.FinishReason.STOP) throw new IllegalArgumentException("Phone AI didn't finish the recipe. The original text has been kept.");
            String json = candidate.getText();
            if (json == null || json.length() > 24000) throw new IllegalArgumentException("Phone AI returned an invalid recipe. The original text has been kept.");
            JSObject result = new JSObject(); result.put("json", json); return result;
        });
    }

    /** Proposes recipe boundaries inside a timed transcript; the caller validates every value. */
    void sections(PluginCall call) {
        com.getcapacitor.JSArray input = call.getArray("segments");
        if (input == null || input.length() < 2 || input.length() > 120) { call.reject("Phone AI needs between 2 and 120 timed transcript lines.", "AI_INPUT"); return; }
        StringBuilder spoken = new StringBuilder();
        JSONArray lines = new JSONArray();
        long lastMs = 0;
        try {
            for (int index = 0; index < input.length(); index++) {
                JSONObject item = input.getJSONObject(index);
                long start = item.optLong("startMs", -1L);
                String text = item.optString("text", "").replaceAll("\\s+", " ").trim();
                if (start < 0 || text.isEmpty()) throw new IllegalArgumentException("Phone AI needs timed transcript lines.");
                if (text.length() > 1200) text = text.substring(0, 1200);
                JSONObject line = new JSONObject(); line.put("startMs", start); line.put("text", text);
                lines.put(line);
                spoken.append(text).append(' ');
                lastMs = Math.max(lastMs, start);
            }
        } catch (Exception e) { call.reject("Phone AI needs timed transcript lines.", "AI_INPUT"); return; }
        if (spoken.length() > 12000) { call.reject("This transcript is too long for the phone's AI. Choose a start and end time for one recipe.", "AI_INPUT"); return; }
        long lastLineMs = lastMs;
        long durationMs = call.getData().optLong("durationMs", 0L);
        long lastSectionEndMs = durationMs > lastLineMs ? durationMs : lastLineMs;
        run(call, () -> {
            if (await(model().checkStatus(), 20) != FeatureStatus.AVAILABLE) throw new IllegalArgumentException("Set up phone AI before analyzing this audio. No cloud service will be used.");
            String prompt = RecipeAiPrompts.sections(lines, lastSectionEndMs);
            GenerateContentRequest.Builder builder = new GenerateContentRequest.Builder(new TextPart(prompt));
            builder.setTemperature(0.1f); builder.setCandidateCount(1); builder.setMaxOutputTokens(700);
            GenerateContentRequest request = builder.build();
            int limit = await(model().getTokenLimit(), 20);
            int tokens = await(model().countTokens(request), 20).getTotalTokens();
            if (tokens > 4000 || tokens + 700 > limit) throw new IllegalArgumentException("This transcript is too long for the phone's AI. Choose a start and end time for one recipe.");
            GenerateContentResponse response = await(model().generateContent(request), 90);
            if (response.getCandidates().isEmpty()) throw new IllegalArgumentException("Phone AI found no recipe boundaries. Choose a start and end time instead.");
            Candidate candidate = response.getCandidates().get(0);
            if (candidate.getFinishReason() == null || candidate.getFinishReason() != Candidate.FinishReason.STOP) throw new IllegalArgumentException("Phone AI didn't finish finding recipes. Choose a start and end time instead.");
            String json = candidate.getText();
            if (json == null || json.length() > 8000) throw new IllegalArgumentException("Phone AI returned invalid recipe boundaries. Choose a start and end time instead.");
            JSObject result = new JSObject(); result.put("json", json); return result;
        });
    }

    void setForeground(boolean active) {
        foreground = active;
        if (!active) cancel();
    }

    void cancel() { cancelled = true; ListenableFuture<?> task = pending; if (task != null) task.cancel(true); }

    void close() {
        closed = true; setForeground(false); worker.shutdownNow();
        synchronized (this) { if (model != null) model.getGenerativeModel().close(); }
    }
}
