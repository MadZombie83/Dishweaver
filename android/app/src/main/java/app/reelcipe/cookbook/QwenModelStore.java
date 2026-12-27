package app.reelcipe.cookbook;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.util.concurrent.CancellationException;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;
import java.util.function.BiConsumer;
import okhttp3.*;

/** A single pinned, private, integrity-checked model. No arbitrary model URLs or credentials. */
final class QwenModelStore {
    static final String REVISION = "91cad51170dc346986eccefdc2dd33a9da36ead9";
    static final String NAME = "qwen2.5-1.5b-instruct-q4_k_m.gguf";
    static final String SHA256 = "6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e";
    static final long SIZE = 1117320736L;
    static final String URL = "https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/" + REVISION + "/" + NAME;
    final File model, partial;
    private final File marker;
    private volatile Call transfer;
    QwenModelStore(File root) {
        model = new File(root, NAME); partial = new File(root, NAME + ".part"); marker = new File(root, "verified.txt");
    }
    private String signature() { return SHA256 + ":" + model.length() + ":" + model.lastModified(); }
    boolean ready() {
        try { return model.length() == SIZE && marker.isFile() && marker.length() <= 128 && new String(Files.readAllBytes(marker.toPath()), StandardCharsets.UTF_8).equals(signature()); }
        catch (IOException e) { return false; }
    }
    long downloaded() { return ready() ? SIZE : Math.min(SIZE, partial.length()); }
    long storedBytes() { return model.length() + partial.length(); }
    void cancel() { Call active = transfer; if (active != null) active.cancel(); }
    void remove() throws IOException {
        Files.deleteIfExists(marker.toPath()); Files.deleteIfExists(model.toPath()); Files.deleteIfExists(partial.toPath());
    }
    static boolean validRange(String value, long offset, long size) {
        return ("bytes " + offset + "-" + (size - 1) + "/" + size).equals(value);
    }
    static String digest(File file, BooleanSupplier cancelled) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (InputStream in = new FileInputStream(file)) {
            byte[] buffer = new byte[128 * 1024]; int n;
            while ((n = in.read(buffer)) != -1) { if (cancelled.getAsBoolean()) throw new CancellationException(); digest.update(buffer, 0, n); }
        }
        StringBuilder hex = new StringBuilder(); for (byte b : digest.digest()) hex.append(String.format("%02x", b)); return hex.toString();
    }
    void download(BooleanSupplier cancelled, BiConsumer<Long, String> progress) throws Exception {
        if (ready()) return;
        File root = model.getParentFile();
        if (!root.isDirectory() && !root.mkdirs()) throw new IOException("Qwen's download folder couldn't be created.");
        // Recover a process exit between atomic rename and writing the verification marker.
        if (model.length() == SIZE) {
            progress.accept(SIZE, "verifying");
            if (SHA256.equals(digest(model, cancelled))) {
                Files.write(marker.toPath(), signature().getBytes(StandardCharsets.UTF_8));
                progress.accept(SIZE, "ready"); return;
            }
            Files.deleteIfExists(marker.toPath()); Files.delete(model.toPath());
        }
        long offset = partial.length();
        if (offset > SIZE) { Files.delete(partial.toPath()); offset = 0; }
        if (root.getUsableSpace() < SIZE - offset + 256L * 1048576) throw new IOException("Free at least 1.4 GB of phone storage for the Qwen download.");
        OkHttpClient client = new OkHttpClient.Builder().connectTimeout(30, TimeUnit.SECONDS).readTimeout(45, TimeUnit.SECONDS)
            .callTimeout(30, TimeUnit.MINUTES).followSslRedirects(false).build();
        try {
            if (offset < SIZE) {
                Request.Builder request = new Request.Builder().url(URL).header("Accept-Encoding", "identity");
                if (offset > 0) request.header("Range", "bytes=" + offset + "-");
                transfer = client.newCall(request.build());
                if (cancelled.getAsBoolean()) throw new CancellationException();
                try (Response response = transfer.execute()) {
                    if (!response.request().url().isHttps()) throw new IOException("Qwen requires a secure download.");
                    if (response.code() == 200) offset = 0; // Server ignored Range; replace, never append.
                    else if (response.code() != 206 || !validRange(response.header("Content-Range"), offset, SIZE))
                        throw new IOException("Qwen download failed (HTTP " + response.code() + "). Retry on Wi-Fi.");
                    ResponseBody body = response.body();
                    if (body == null || body.contentLength() != SIZE - offset) throw new IOException("Qwen download size didn't match. Retry the download.");
                    long written = offset, last = 0;
                    try (InputStream in = body.byteStream(); FileOutputStream out = new FileOutputStream(partial, offset > 0)) {
                        byte[] buffer = new byte[128 * 1024]; int n;
                        progress.accept(written, "downloading");
                        while ((n = in.read(buffer)) != -1) {
                            if (cancelled.getAsBoolean()) throw new CancellationException();
                            if (written + n > SIZE) throw new IOException("Qwen download exceeded its expected size.");
                            out.write(buffer, 0, n); written += n;
                            if (System.nanoTime() - last > 250_000_000L) { progress.accept(written, "downloading"); last = System.nanoTime(); }
                        }
                        out.getFD().sync();
                    }
                    if (written != SIZE) throw new IOException("Qwen download was interrupted. Tap Resume download.");
                }
            }
            progress.accept(SIZE, "verifying");
            if (!SHA256.equals(digest(partial, cancelled))) { Files.deleteIfExists(partial.toPath()); throw new IOException("Qwen's integrity check failed. Download the model again."); }
            if (cancelled.getAsBoolean()) throw new CancellationException();
            Files.move(partial.toPath(), model.toPath(), StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
            Files.write(marker.toPath(), signature().getBytes(StandardCharsets.UTF_8));
            progress.accept(SIZE, "ready");
        } finally { transfer = null; client.connectionPool().evictAll(); client.dispatcher().executorService().shutdown(); }
    }
}
