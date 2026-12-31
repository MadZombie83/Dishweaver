package app.reelcipe.cookbook;

import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.security.MessageDigest;
import java.util.concurrent.CancellationException;
import java.util.function.BooleanSupplier;

/** Platform-independent artifact checks; never trust filename, size or local mtime alone. */
final class SpeechArtifacts {
    static boolean validRange(String value, long offset, long total) {
        return offset >= 0 && offset < total && ("bytes " + offset + "-" + (total - 1) + "/" + total).equals(value);
    }
    static String digest(File file, BooleanSupplier cancelled) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (InputStream in = new FileInputStream(file)) {
            byte[] buffer = new byte[65536]; int n;
            while ((n = in.read(buffer)) != -1) {
                if (cancelled.getAsBoolean()) throw new CancellationException();
                digest.update(buffer, 0, n);
            }
        }
        if (cancelled.getAsBoolean()) throw new CancellationException();
        StringBuilder hex = new StringBuilder();
        for (byte value : digest.digest()) hex.append(String.format("%02x", value));
        return hex.toString();
    }
}
