package app.reelcipe.cookbook;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.UUID;

/**
 * Keeps a backup file in the app cache while Android's document picker is open.
 *
 * The cookbook JSON must not stay inside the pending Capacitor plugin call:
 * Capacitor saves that call's options when the picker pauses the activity, and
 * a backup of a real cookbook is large enough for Android to kill the app with
 * TransactionTooLargeException. Only the small staged file name is saved.
 */
final class BackupExportFile {
    static final String PREFIX = "backup-export-";
    static final String SUFFIX = ".json";

    private BackupExportFile() {}

    static File stage(File cacheDir, String content) throws IOException {
        if (!cacheDir.isDirectory() && !cacheDir.mkdirs()) throw new IOException("Cache unavailable");
        clear(cacheDir);
        File file = new File(cacheDir, PREFIX + UUID.randomUUID() + SUFFIX);
        try (FileOutputStream output = new FileOutputStream(file)) {
            output.write(content.getBytes(StandardCharsets.UTF_8));
        } catch (IOException error) {
            file.delete();
            throw error;
        }
        return file;
    }

    /** Resolves only a plain staged file name inside the cache directory. */
    static File resolve(File cacheDir, String savedName) {
        if (savedName == null || savedName.isEmpty()) return null;
        if (!savedName.equals(new File(savedName).getName())) return null;
        if (!savedName.startsWith(PREFIX) || !savedName.endsWith(SUFFIX)) return null;
        return new File(cacheDir, savedName);
    }

    static void copy(File source, OutputStream output) throws IOException {
        try (InputStream input = new FileInputStream(source)) {
            byte[] buffer = new byte[8192];
            int read;
            while ((read = input.read(buffer)) != -1) output.write(buffer, 0, read);
        }
    }

    static void clear(File cacheDir) {
        File[] files = cacheDir.listFiles();
        if (files == null) return;
        for (File file : files) {
            String name = file.getName();
            if (file.isFile() && name.startsWith(PREFIX) && name.endsWith(SUFFIX)) file.delete();
        }
    }
}
