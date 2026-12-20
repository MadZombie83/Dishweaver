package app.reelcipe.cookbook;

import org.junit.Test;
import java.util.HashSet;
import java.util.List;
import static org.junit.Assert.*;

public class VideoCoverSamplesTest {
    @Test public void prefersThreeSpreadOutFramesPastTheOpeningTitleThenFallbacks() {
        List<Long> times = VideoCoverSamples.times(60000);
        assertEquals(3, VideoCoverSamples.COUNT);
        assertTrue(times.size() > VideoCoverSamples.COUNT);
        assertEquals(12000L, times.get(0).longValue());
        assertEquals(30000L, times.get(1).longValue());
        assertEquals(48000L, times.get(2).longValue());
        assertEquals("frame times must be unique", times.size(), new HashSet<>(times).size());
        for (long time : times) assertTrue(time >= 0 && time < 60000);
    }

    @Test public void keepsEveryChoiceInsideShortVideos() {
        List<Long> times = VideoCoverSamples.times(1000);
        assertTrue(times.size() >= VideoCoverSamples.COUNT);
        assertEquals("frame times must be unique", times.size(), new HashSet<>(times).size());
        for (long time : times) assertTrue(time >= 0 && time < 1000);
    }

    @Test public void rejectsVideosWithoutADuration() {
        for (long duration : new long[]{0, -1}) {
            try { VideoCoverSamples.times(duration); fail("Accepted invalid duration"); }
            catch (IllegalArgumentException expected) { }
        }
    }
}
