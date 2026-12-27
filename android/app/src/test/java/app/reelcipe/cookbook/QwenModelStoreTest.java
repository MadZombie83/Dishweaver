package app.reelcipe.cookbook;

import org.junit.Test;
import java.io.File;
import java.nio.file.Files;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.CancellationException;
import static org.junit.Assert.*;

public class QwenModelStoreTest {
    @Test public void rangeMustMatchExactOffsetAndTotal() {
        assertTrue(QwenModelStore.validRange("bytes 4-9/10",4,10));
        for(String header:new String[]{null,"bytes 0-9/10","bytes 4-8/10","bytes 4-9/11","bytes */10"}) assertFalse(QwenModelStore.validRange(header,4,10));
    }
    @Test public void digestChecksContentAndCanBeCancelled() throws Exception {
        File file=File.createTempFile("dishweaver-qwen-", ".test");
        try {
            Files.write(file.toPath(),"abc".getBytes(StandardCharsets.UTF_8));
            assertEquals("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",QwenModelStore.digest(file,()->false));
            try { QwenModelStore.digest(file,()->true); fail("Cancellation ignored"); } catch(CancellationException expected) { }
        } finally { Files.deleteIfExists(file.toPath()); }
    }
    @Test public void partialOrUnverifiedFileIsNeverReady() throws Exception {
        File folder=Files.createTempDirectory("dishweaver-qwen-").toFile();
        QwenModelStore store=new QwenModelStore(folder);
        try {
            assertFalse(store.ready()); assertEquals(0,store.downloaded());
            Files.write(store.partial.toPath(),new byte[]{1,2,3});
            assertFalse(store.ready()); assertEquals(3,store.downloaded());
            Files.write(store.model.toPath(),new byte[]{1,2,3});
            assertFalse(store.ready());
            store.remove(); assertFalse(store.partial.exists()); assertFalse(store.model.exists());
        } finally { Files.deleteIfExists(folder.toPath()); }
    }
}
