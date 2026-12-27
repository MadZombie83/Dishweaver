package app.reelcipe.cookbook;

import static org.junit.Assert.assertArrayEquals;

import java.util.Random;
import org.junit.Test;

public class VideoFrameReaderTest {
    private static int[] reference(int[] source, int width, int height, int radius, boolean max) {
        int[] out = new int[source.length];
        for (int y = 0; y < height; y++) {
            for (int x = 0; x < width; x++) {
                int best = source[y * width + x];
                for (int dy = -radius; dy <= radius; dy++) {
                    for (int dx = -radius; dx <= radius; dx++) {
                        int yy = Math.max(0, Math.min(height - 1, y + dy));
                        int xx = Math.max(0, Math.min(width - 1, x + dx));
                        int value = source[yy * width + xx];
                        best = max ? Math.max(best, value) : Math.min(best, value);
                    }
                }
                out[y * width + x] = best;
            }
        }
        return out;
    }

    @Test public void slidingWindowMatchesClampedSquareNeighborhood() {
        Random random = new Random(7);
        for (int[] size : new int[][] { { 1, 1 }, { 7, 5 }, { 16, 9 } }) {
            int width = size[0], height = size[1];
            int[] source = new int[width * height];
            for (int index = 0; index < source.length; index++) source[index] = random.nextInt(256);
            for (int radius : new int[] { 1, 2, 4 }) {
                assertArrayEquals("min " + width + "x" + height + " r" + radius,
                    reference(source, width, height, radius, false), VideoFrameReader.filter(source, width, height, radius, false));
                assertArrayEquals("max " + width + "x" + height + " r" + radius,
                    reference(source, width, height, radius, true), VideoFrameReader.filter(source, width, height, radius, true));
            }
        }
    }
}
