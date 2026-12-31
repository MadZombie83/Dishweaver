package app.reelcipe.cookbook;

import org.junit.Test;
import org.junit.Rule;
import org.junit.rules.TemporaryFolder;
import java.io.File;
import java.nio.file.Files;
import java.util.concurrent.CancellationException;
import static org.junit.Assert.*;

public class SpeechArtifactsTest {
    @Rule public TemporaryFolder temporary = new TemporaryFolder();
    @Test public void resumeRequiresExactOffsetAndTotal() {
        assertTrue(SpeechArtifacts.validRange("bytes 20-99/100", 20, 100));
        assertFalse(SpeechArtifacts.validRange("bytes 0-99/100", 20, 100));
        assertFalse(SpeechArtifacts.validRange("bytes 20-98/100", 20, 100));
        assertFalse(SpeechArtifacts.validRange("bytes 20-99/101", 20, 100));
        assertFalse(SpeechArtifacts.validRange(null, 20, 100));
        assertFalse(SpeechArtifacts.validRange("bytes 100-99/100", 100, 100));
    }
    @Test public void corruptedBytesFailEvenWhenLengthAndTimestampAreUnchanged() throws Exception {
        File model = temporary.newFile();
        Files.write(model.toPath(), new byte[]{1, 2, 3}); long timestamp = model.lastModified();
        String expected = SpeechArtifacts.digest(model, () -> false);
        Files.write(model.toPath(), new byte[]{1, 9, 3}); assertTrue(model.setLastModified(timestamp));
        assertNotEquals(expected, SpeechArtifacts.digest(model, () -> false));
    }
    @Test(expected = CancellationException.class) public void cancellingVerificationStopsBeforeAcceptance() throws Exception {
        File model = temporary.newFile(); Files.write(model.toPath(), new byte[]{1});
        SpeechArtifacts.digest(model, () -> true);
    }
}
