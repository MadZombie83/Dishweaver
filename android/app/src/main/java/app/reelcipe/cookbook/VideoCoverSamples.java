package app.reelcipe.cookbook;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;

/** Spread-out frame times that skip the opening title, with fallbacks when a frame can't be kept. */
final class VideoCoverSamples {
    static final int COUNT = 3;
    private static final double[] PREFERRED = { 0.2, 0.5, 0.8 };
    private static final double[] FALLBACK = { 0.1, 0.35, 0.65, 0.9, 0.05, 0.95, 0.02, 0.98 };

    static List<Long> times(long durationMs) {
        if (durationMs <= 0) throw new IllegalArgumentException("Video has no duration.");
        long last = Math.max(0L, durationMs - 1L);
        LinkedHashSet<Long> times = new LinkedHashSet<>();
        for (double[] positions : new double[][] { PREFERRED, FALLBACK }) {
            for (double position : positions) {
                times.add(Math.min(last, Math.round(durationMs * position)));
            }
        }
        return new ArrayList<>(times);
    }
}
