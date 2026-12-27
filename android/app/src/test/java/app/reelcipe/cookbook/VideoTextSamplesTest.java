package app.reelcipe.cookbook;

import org.junit.Test;
import java.util.List;
import static org.junit.Assert.*;

public class VideoTextSamplesTest {
    @Test public void readsOpeningTitleAndTheEndWithinABoundedNumberOfFrames() {
        List<Long> times = VideoTextSamples.times(0, 600000);
        assertTrue(times.size() <= 24);
        assertEquals(Long.valueOf(0), times.get(0));
        assertTrue(times.contains(1000L)); assertTrue(times.contains(2000L)); assertTrue(times.contains(5000L));
        assertEquals(Long.valueOf(599900), times.get(times.size()-1));
        for(int i=1;i<times.size();i++) assertTrue(times.get(i)>times.get(i-1));
    }
    @Test public void aLaterRecipeWindowUsesAbsoluteTimesAndNeverReadsOtherRecipes() {
        for(long time : VideoTextSamples.times(1200000,1260000)) assertTrue(time>=1200000 && time<1260000);
        assertEquals(1,VideoTextSamples.times(0,10).size());
    }
    @Test public void invalidAndOverlongWindowsAreRejected() {
        for(long[] range : new long[][]{{-1,10},{10,10},{0,600001}}) {
            try { VideoTextSamples.times(range[0],range[1]); fail("Accepted invalid window"); }
            catch(IllegalArgumentException expected) { }
        }
    }
}
