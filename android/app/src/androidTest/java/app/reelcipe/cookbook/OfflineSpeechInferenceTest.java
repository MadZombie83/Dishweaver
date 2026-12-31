package app.reelcipe.cookbook;

import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;
import static org.junit.Assume.assumeTrue;
import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;

/** Optional on-device JNI probes, never imports a cookbook or captures a microphone. */
@RunWith(AndroidJUnit4.class)
public class OfflineSpeechInferenceTest {
    @Test public void silenceProducesNoTextWithoutLoadingAModel() {
        assumeTrue(OfflineSpeechRuntime.supported());
        OfflineSpeechRuntime.begin();
        byte[] result = OfflineSpeechRuntime.transcribe("not-a-model".getBytes(StandardCharsets.UTF_8), new float[48000]);
        assertEquals(0, result.length);
    }
    @Test public void cancelledSessionCannotProduceATranscript() {
        assumeTrue(OfflineSpeechRuntime.supported());
        OfflineSpeechRuntime.begin(); OfflineSpeechRuntime.cancel();
        try {
            OfflineSpeechRuntime.transcribe("not-a-model".getBytes(StandardCharsets.UTF_8), new float[16000]);
            fail("Cancelled session was accepted");
        } catch (IllegalStateException expected) { assertTrue(expected.getMessage().contains("cancelled")); }
    }
    @Test public void installedPinnedModelAcceptsPrivateTestPcm() throws Exception {
        assumeTrue(OfflineSpeechRuntime.supported());
        var context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        File model = new File(context.getExternalFilesDir(null), "speech-test-model.bin");
        File pcm = new File(context.getExternalFilesDir(null), "speech-test-audio.pcm");
        // Supply project-owned/synthetic PCM explicitly. Never use household audio implicitly.
        assumeTrue("Pinned model and project-owned PCM were not supplied", model.isFile() && pcm.isFile());
        SpeechModelStore catalog = new SpeechModelStore(context);
        assertEquals(catalog.size, model.length());
        assertEquals(catalog.hash, SpeechArtifacts.digest(model, () -> false));
        assertTrue(pcm.length() >= 8000 && pcm.length() <= 16000 * 120 * 2 && pcm.length() % 2 == 0);
        byte[] bytes = Files.readAllBytes(pcm.toPath()); float[] audio = new float[bytes.length / 2];
        for (int i = 0; i < audio.length; i++) audio[i] = (short)((bytes[2 * i] & 255) | bytes[2 * i + 1] << 8) / 32768f;
        try {
            OfflineSpeechRuntime.begin();
            String text = new String(OfflineSpeechRuntime.transcribe(model.getAbsolutePath().getBytes(StandardCharsets.UTF_8), audio), StandardCharsets.UTF_8);
            assertFalse("Expected non-silent synthetic speech", text.trim().isEmpty());
        } finally { java.util.Arrays.fill(audio, 0); java.util.Arrays.fill(bytes, (byte)0); }
    }
}
