package app.reelcipe.cookbook;

import org.junit.Test;
import static org.junit.Assert.*;

public class SpeechTranscriptBufferTest {
    @Test public void keepsWholeSegmentsAndTheirAbsoluteOffsets() {
        SpeechTranscriptBuffer buffer = new SpeechTranscriptBuffer(30, 3);
        assertTrue(buffer.add("  1 cup milk  ", 60000));
        assertTrue(buffer.add("Stir.", 63000));
        assertEquals("1 cup milk", buffer.getSegments().get(0));
        assertEquals(Long.valueOf(63000), buffer.getStarts().get(1));
        assertFalse(buffer.isComplete(false));
        assertTrue(buffer.isComplete(true));
    }
    @Test public void countsSeparatorsAndNeverSkipsAnOverflowThenKeepsLaterWords() {
        SpeechTranscriptBuffer buffer = new SpeechTranscriptBuffer(10, 5);
        assertTrue(buffer.add("12345", 0));
        assertTrue(buffer.add("1234", 1));
        assertFalse(buffer.add("more", 2));
        assertFalse(buffer.add("x", 3));
        assertEquals(2, buffer.getSegments().size());
        assertTrue(buffer.isTruncated());
        assertFalse(buffer.isComplete(true));
    }
    @Test public void aLongFirstSegmentIsNotSlicedThroughAnAmount() {
        SpeechTranscriptBuffer buffer = new SpeechTranscriptBuffer(8, 120);
        assertFalse(buffer.add("1/2 cup milk", 0));
        assertTrue(buffer.getSegments().isEmpty());
        assertFalse(buffer.isComplete(true));
    }
    @Test public void segmentLimitFlagsPartialEvenWhenTheEngineFinishes() {
        SpeechTranscriptBuffer buffer = new SpeechTranscriptBuffer(16000, 120);
        for (int index = 0; index < 120; index++) assertTrue(buffer.add("step", index));
        assertFalse(buffer.add("last ingredient", 121));
        assertEquals(120, buffer.getSegments().size());
        assertFalse(buffer.isComplete(true));
    }
}
