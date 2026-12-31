package app.reelcipe.cookbook;

import android.Manifest;
import android.app.ActivityManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.os.SystemClock;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.Arrays;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Foreground, push-to-record dictation. No cookbook writes, services or remote ASR. */
@CapacitorPlugin(name = "OfflineSpeech", permissions = {
    @Permission(alias = "microphone", strings = {Manifest.permission.RECORD_AUDIO})
})
public class OfflineSpeechPlugin extends Plugin {
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private SpeechModelStore store;
    private SharedPreferences preferences;
    private volatile boolean foreground = true, closed, busy, cancelled, stop;
    private volatile String active, phase = "idle";
    private volatile AudioRecord recorder;
    private boolean supported;

    @Override public void load() {
        preferences = getContext().getSharedPreferences("dishweaver-offline-speech", Context.MODE_PRIVATE);
        ActivityManager.MemoryInfo memory = new ActivityManager.MemoryInfo();
        ((ActivityManager)getContext().getSystemService(Context.ACTIVITY_SERVICE)).getMemoryInfo(memory);
        try { store = new SpeechModelStore(getContext()); supported = OfflineSpeechRuntime.supported() && memory.totalMem >= 3L * 1024 * 1024 * 1024; }
        catch (Exception e) { supported = false; }
    }
    private boolean enabled() { return preferences.getBoolean("enabled", false); }
    private JSObject state() {
        JSObject value = new JSObject();
        value.put("enabled", enabled()); value.put("supported", supported);
        value.put("status", !supported ? "unsupported" : busy ? phase : !enabled() ? "disabled" : store.present() ? "ready" : "model-required");
        value.put("phase", phase); value.put("processing", "device"); value.put("language", "en");
        value.put("microphonePermission", getPermissionState("microphone").toString().toLowerCase(java.util.Locale.ROOT));
        value.put("model", "Whisper Base English"); value.put("totalBytes", store == null ? 147964211L : store.size);
        value.put("downloadedBytes", store == null ? 0 : store.downloaded());
        value.put("storedBytes", store == null ? 0 : store.storedBytes()); return value;
    }
    @PluginMethod public void status(PluginCall call) { call.resolve(state()); }
    @PluginMethod public synchronized void configure(PluginCall call) {
        boolean enable = Boolean.TRUE.equals(call.getBoolean("enabled"));
        if (enable && !supported) { call.reject("Local speech is unavailable on this device."); return; }
        // A failed preference write must not look like an enabled recording feature.
        if (!preferences.edit().putBoolean("enabled", enable).commit()) { call.reject("Speech settings could not be stored."); return; }
        if (!enable) interrupt(); call.resolve(state());
    }
    private synchronized boolean claim(PluginCall call, String next) {
        if (closed || !foreground || !supported || !enabled()) { call.reject("Enable Voice & speech on a supported device first."); return false; }
        if (busy) { call.reject("Speech is still finishing another operation."); return false; }
        busy = true; cancelled = false; stop = false; phase = next; return true;
    }
    @PluginMethod public void install(PluginCall call) {
        if (!claim(call, "downloading")) return;
        worker.execute(() -> {
            try {
                store.install(() -> cancelled || closed || !foreground || !enabled(), (bytes, stage) -> {
                    phase = stage; JSObject event = state(); event.put("downloadedBytes", bytes); notifyListeners("modelProgress", event);
                });
                // Notices are packaged with the APK and also retained with the downloaded model.
                for (String asset : new String[]{"speech/model-manifest.json", "licenses/whisper.cpp-MIT.txt", "licenses/Whisper-MIT.txt"}) {
                    try (java.io.InputStream in = getContext().getAssets().open("public/" + asset)) {
                        Files.copy(in, new File(store.model.getParentFile(), new File(asset).getName()).toPath(), java.nio.file.StandardCopyOption.REPLACE_EXISTING);
                    }
                }
                synchronized (this) { busy = false; phase = "idle"; }
                if (cancelled || !foreground) call.reject("Speech download cancelled. Resume when ready."); else call.resolve(state());
            } catch (Exception e) {
                synchronized (this) { busy = false; phase = "idle"; }
                call.reject(cancelled ? "Speech download cancelled. The partial download is kept." : "Speech download or verification failed. Check storage and retry.");
            }
        });
    }
    @PluginMethod public synchronized void removeModel(PluginCall call) {
        if (busy) { call.reject("Cancel speech and wait before removing the model."); return; }
        try { if (store != null) store.remove(); call.resolve(state()); }
        catch (Exception e) { call.reject("The speech model could not be removed."); }
    }
    @PluginMethod public void start(PluginCall call) {
        String id = call.getString("id", "");
        try { if (!UUID.fromString(id).toString().equals(id)) throw new IllegalArgumentException(); }
        catch (IllegalArgumentException e) { call.reject("Invalid speech session."); return; }
        synchronized (this) {
            if (!claim(call, "permission")) return;
            if (!store.present()) { busy = false; phase = "idle"; call.reject("Download the speech model first."); return; }
            active = id;
        }
        if (getPermissionState("microphone") != PermissionState.GRANTED) requestPermissionForAlias("microphone", call, "microphonePermission");
        else beginCapture(call);
    }
    @PermissionCallback private void microphonePermission(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            synchronized (this) { if (call.getString("id", "").equals(active)) { active = null; busy = false; phase = "idle"; } }
            call.reject("Microphone permission denied. Typing still works.", "PERMISSION_DENIED"); return;
        }
        beginCapture(call);
    }
    private synchronized void beginCapture(PluginCall call) {
        final String id = call.getString("id", "");
        if (!id.equals(active) || cancelled || !foreground || !enabled() || closed) { call.reject("Speech session cancelled."); return; }
        phase = "starting";
        call.resolve();
        worker.execute(() -> capture(id));
    }
    private void event(String id, String stage, String text, String message) {
        JSObject value = new JSObject(); value.put("id", id); value.put("phase", stage);
        if (text != null) value.put("text", text);
        if (message != null) value.put("message", message);
        notifyListeners("session", value);
    }
    private boolean invalid(String id) { return cancelled || closed || !foreground || !enabled() || !id.equals(active); }
    private void capture(String id) {
        short[] audio = null; float[] normalized = null;
        AudioRecord mic = null;
        try {
            if (invalid(id)) return;
            audio = new short[16000 * 120];
            int minimum = AudioRecord.getMinBufferSize(16000, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
            if (minimum <= 0) throw new IllegalStateException("This microphone does not support 16 kHz mono audio.");
            mic = new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, 16000, AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT, Math.max(minimum, 6400));
            synchronized (this) {
                if (invalid(id)) return;
                recorder = mic;
                if (mic.getState() != AudioRecord.STATE_INITIALIZED) throw new IllegalStateException("Microphone unavailable. Close other recording apps.");
                mic.startRecording(); phase = "recording";
            }
            if (mic.getRecordingState() != AudioRecord.RECORDSTATE_RECORDING) throw new IllegalStateException("Microphone could not start.");
            event(id, "recording", null, null);
            int count = 0;
            long deadline = SystemClock.elapsedRealtime() + 120000;
            while (!stop && !invalid(id) && count < audio.length && SystemClock.elapsedRealtime() < deadline) {
                int n = mic.read(audio, count, Math.min(1600, audio.length - count), AudioRecord.READ_BLOCKING);
                if (n < 0 && !stop && !invalid(id)) throw new IllegalStateException("Microphone access was interrupted. Your text is unchanged.");
                if (n > 0) count += n;
                else if (n == 0) Thread.sleep(10);
            }
            synchronized (this) { if (mic.getRecordingState() == AudioRecord.RECORDSTATE_RECORDING) mic.stop(); recorder = null; }
            mic.release(); mic = null;
            if (invalid(id)) return;
            if (count < 4000) throw new IllegalStateException("Record a little longer, then stop to review.");
            phase = "processing"; event(id, "processing", null, null);
            store.verify(() -> invalid(id));
            if (invalid(id)) return;
            normalized = new float[count];
            for (int i = 0; i < count; i++) normalized[i] = audio[i] / 32768f;
            synchronized (this) { if (invalid(id)) return; OfflineSpeechRuntime.begin(); }
            String text = new String(OfflineSpeechRuntime.transcribe(store.model.getAbsolutePath().getBytes(StandardCharsets.UTF_8), normalized), StandardCharsets.UTF_8).trim();
            if (invalid(id)) return;
            event(id, "review", text, text.isEmpty() ? "No clear speech was recognized. Try again or type instead." : null);
        } catch (Exception | LinkageError | OutOfMemoryError e) {
            if (!invalid(id)) event(id, "error", null, e instanceof SecurityException ? "Microphone permission was revoked. Typing still works." :
                "Speech could not finish. Check microphone access, free memory and repair the model if needed. Your text is unchanged.");
        } finally {
            synchronized (this) {
                if (mic != null) { try { mic.stop(); } catch (IllegalStateException ignored) {} mic.release(); }
                recorder = null; if (id.equals(active)) active = null; busy = false; phase = "idle";
            }
            if (audio != null) Arrays.fill(audio, (short)0); if (normalized != null) Arrays.fill(normalized, 0);
        }
    }
    @PluginMethod public synchronized void stop(PluginCall call) {
        if (!call.getString("id", "").equals(active)) { call.reject("Speech session is no longer active."); return; }
        stop = true; call.resolve();
    }
    private synchronized void interrupt() {
        cancelled = true; stop = true; if (store != null) store.cancel();
        if (supported) OfflineSpeechRuntime.cancel();
        String id = active; active = null;
        // Permission UI has no worker to clean up. A late callback cannot restart it.
        if (phase.equals("permission")) { busy = false; phase = "idle"; }
        AudioRecord mic = recorder;
        if (mic != null) try { mic.stop(); } catch (IllegalStateException ignored) {}
        if (id != null) event(id, "cancelled", null, "Recording stopped. Your text is unchanged.");
    }
    @PluginMethod public void cancel(PluginCall call) { interrupt(); call.resolve(); }
    @Override protected void handleOnPause() { foreground = false; interrupt(); }
    @Override protected void handleOnResume() { foreground = true; }
    @Override protected void handleOnDestroy() { closed = true; interrupt(); worker.shutdown(); }
}
