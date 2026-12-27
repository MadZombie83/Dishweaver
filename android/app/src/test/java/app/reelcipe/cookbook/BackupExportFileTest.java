package app.reelcipe.cookbook;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.Arrays;
import org.junit.Test;

public class BackupExportFileTest {
    @Test public void stagesAndCopiesTheExactCookbookJson() throws Exception {
        File cache = Files.createTempDirectory("dishweaver-backup-test").toFile();
        try {
            String content = "{\"format\":\"reelcipe-backup\",\"title\":\"Crème brûlée\"}";
            File staged = BackupExportFile.stage(cache, content);
            assertTrue(staged.isFile());
            assertEquals(staged.getAbsoluteFile(), BackupExportFile.resolve(cache, staged.getName()).getAbsoluteFile());
            ByteArrayOutputStream output = new ByteArrayOutputStream();
            BackupExportFile.copy(staged, output);
            assertEquals(content, output.toString(StandardCharsets.UTF_8));
        } finally {
            BackupExportFile.clear(cache);
            cache.delete();
        }
    }

    @Test public void clearsOldStagedFilesButKeepsOtherCacheFiles() throws Exception {
        File cache = Files.createTempDirectory("dishweaver-backup-test").toFile();
        try {
            File old = BackupExportFile.stage(cache, "old backup");
            File other = new File(cache, "keep-me.txt");
            Files.write(other.toPath(), "keep".getBytes(StandardCharsets.UTF_8));
            File fresh = BackupExportFile.stage(cache, "new backup");
            assertFalse(old.exists());
            assertTrue(other.isFile());
            assertTrue(fresh.isFile());
            assertNull(BackupExportFile.resolve(cache, "../" + fresh.getName()));
            assertNull(BackupExportFile.resolve(cache, "other.json"));
            assertNull(BackupExportFile.resolve(cache, ""));
            assertTrue(Arrays.asList(cache.listFiles()).contains(fresh));
        } finally {
            BackupExportFile.clear(cache);
            for (File file : cache.listFiles()) file.delete();
            cache.delete();
        }
    }
}
