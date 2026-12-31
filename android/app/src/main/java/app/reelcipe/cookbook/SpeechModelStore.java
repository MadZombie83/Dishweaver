package app.reelcipe.cookbook;

import android.content.Context;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.concurrent.CancellationException;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;
import java.util.function.BiConsumer;
import okhttp3.*;
import org.json.*;

/** The catalog is shipped inside the signed APK, never fetched or supplied by a caller. */
final class SpeechModelStore {
    final String id, name, hash, url;
    final long size;
    final File model, partial;
    private volatile Call transfer;
    SpeechModelStore(Context context) throws Exception {
        JSONObject manifest;
        try (InputStream in = context.getAssets().open("public/speech/model-manifest.json")) {
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            byte[] buffer = new byte[4096]; int n;
            while ((n = in.read(buffer)) != -1) {
                if (bytes.size() + n > 32768) throw new IOException("Invalid speech catalog.");
                bytes.write(buffer, 0, n);
            }
            manifest = new JSONObject(bytes.toString("UTF-8"));
        }
        if (manifest.getInt("schemaVersion") != 1) throw new IOException("Unsupported speech catalog.");
        JSONObject entry = manifest.getJSONArray("models").getJSONObject(0);
        id = entry.getString("id"); name = entry.getString("file"); hash = entry.getString("sha256");
        url = entry.getString("sourceUrl"); size = entry.getLong("sizeBytes");
        if (!id.equals("base.en") || !name.equals("ggml-base.en.bin") || !hash.matches("[a-f0-9]{64}") ||
                !entry.getString("license").equals("MIT") || !entry.getString("revision").matches("[a-f0-9]{40}") ||
                !url.equals("https://huggingface.co/ggerganov/whisper.cpp/resolve/" + entry.getString("revision") + "/" + name) ||
                size < 100000000 || size > 200000000) throw new IOException("Unapproved speech model.");
        File root = new File(context.getNoBackupFilesDir(), "offline-speech");
        model = new File(root, name); partial = new File(root, name + ".part");
    }
    boolean present() { return model.isFile() && model.length() == size; }
    long downloaded() { return present() ? size : Math.min(size, partial.length()); }
    long storedBytes() { return model.length() + partial.length(); }
    void cancel() { Call c = transfer; if (c != null) c.cancel(); }
    void remove() throws IOException { Files.deleteIfExists(model.toPath()); Files.deleteIfExists(partial.toPath()); }
    // Recheck actual bytes before every inference; size/mtime alone are not integrity evidence.
    void verify(BooleanSupplier cancelled) throws Exception {
        if (!present() || !hash.equals(SpeechArtifacts.digest(model, cancelled)))
            throw new IOException("Speech model is missing or corrupt. Use Repair model in Voice & speech.");
    }
    void install(BooleanSupplier cancelled, BiConsumer<Long, String> progress) throws Exception {
        if (present()) {
            progress.accept(size, "verifying");
            if (hash.equals(SpeechArtifacts.digest(model, cancelled))) return;
            Files.delete(model.toPath());
        }
        File root = model.getParentFile();
        if (!root.isDirectory() && !root.mkdirs()) throw new IOException("Could not create speech model storage.");
        long offset = partial.length();
        if (offset > size) { Files.delete(partial.toPath()); offset = 0; }
        if (root.getUsableSpace() < size - offset + 256L * 1048576) throw new IOException("Free at least 400 MiB for the speech model and installation space.");
        OkHttpClient client = new OkHttpClient.Builder().connectTimeout(30, TimeUnit.SECONDS)
            .readTimeout(45, TimeUnit.SECONDS).callTimeout(20, TimeUnit.MINUTES).followSslRedirects(false).build();
        try {
            if (offset < size) {
                Request.Builder request = new Request.Builder().url(url).header("Accept-Encoding", "identity");
                if (offset > 0) request.header("Range", "bytes=" + offset + "-");
                transfer = client.newCall(request.build());
                if (cancelled.getAsBoolean()) throw new CancellationException();
                try (Response response = transfer.execute()) {
                    if (!response.request().url().isHttps()) throw new IOException("Speech downloads require HTTPS.");
                    if (response.code() == 200) offset = 0;
                    else if (response.code() != 206 || !SpeechArtifacts.validRange(response.header("Content-Range"), offset, size))
                        throw new IOException("Speech download could not resume. Retry on Wi-Fi.");
                    ResponseBody body = response.body();
                    if (body == null || body.contentLength() != size - offset) throw new IOException("Speech model size did not match the catalog.");
                    long written = offset, last = 0;
                    try (InputStream in = body.byteStream(); FileOutputStream out = new FileOutputStream(partial, offset > 0)) {
                        byte[] buffer = new byte[65536]; int n;
                        while ((n = in.read(buffer)) != -1) {
                            if (cancelled.getAsBoolean()) throw new CancellationException();
                            if (written + n > size) throw new IOException("Speech download exceeded its expected size.");
                            out.write(buffer, 0, n); written += n;
                            long now = System.currentTimeMillis();
                            if (now - last > 250) { progress.accept(written, "downloading"); last = now; }
                        }
                        out.getFD().sync();
                    }
                }
            }
            progress.accept(partial.length(), "verifying");
            if (partial.length() != size || !hash.equals(SpeechArtifacts.digest(partial, cancelled))) {
                Files.deleteIfExists(partial.toPath()); throw new IOException("Speech checksum did not match. Download the model again.");
            }
            if (cancelled.getAsBoolean()) throw new CancellationException();
            Files.move(partial.toPath(), model.toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
            // Keep the exact model manifest and its permissive notices beside the pack.
            progress.accept(size, "ready");
        } finally {
            transfer = null; client.dispatcher().executorService().shutdown(); client.connectionPool().evictAll();
        }
    }
}
