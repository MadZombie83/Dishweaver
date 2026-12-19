package app.reelcipe.cookbook;

import java.util.ArrayList;
import java.util.List;
import java.util.TreeSet;

/** Bounded sample times, including the opening title and the end of the selected span. */
final class VideoTextSamples {
    static final int MAX_FRAMES = 24;
    static List<Long> times(long startMs, long endMs) {
        if (startMs < 0 || endMs <= startMs || endMs - startMs > 600000L) throw new IllegalArgumentException("Choose up to ten minutes of video.");
        long last = Math.max(startMs, endMs - 100);
        TreeSet<Long> times = new TreeSet<>();
        times.add(startMs);
        times.add(Math.min(last, startMs + 250));
        times.add(Math.min(last, startMs + 1000));
        for (int index = 1; index <= MAX_FRAMES - 3; index++) {
            times.add(startMs + (last - startMs) * index / (MAX_FRAMES - 3));
        }
        return new ArrayList<>(times);
    }
}
