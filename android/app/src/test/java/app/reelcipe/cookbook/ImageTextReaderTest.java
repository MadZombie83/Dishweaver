package app.reelcipe.cookbook;

import org.junit.Test;
import static org.junit.Assert.*;

public class ImageTextReaderTest {
    @Test public void boundsDecodedImagesWithoutEnlargingScreenshots() {
        assertEquals(1, ImageTextReader.sampleSize(1080, 1920));
        assertEquals(2, ImageTextReader.sampleSize(3840, 2160));
        assertEquals(4, ImageTextReader.sampleSize(8000, 6000));
        assertEquals(2, ImageTextReader.sampleSize(2049, 1000));
    }
    @Test public void rejectsMissingAndExtremeDimensions() {
        for (int[] size : new int[][] {{-1, 1000}, {1000, 0}, {30001, 100}, {20000, 20000}}) {
            try { ImageTextReader.sampleSize(size[0], size[1]); fail("Accepted invalid dimensions"); } catch (IllegalArgumentException expected) {}
        }
    }
}
