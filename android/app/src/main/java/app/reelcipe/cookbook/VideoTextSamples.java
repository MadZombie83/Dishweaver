package app.reelcipe.cookbook;

import java.util.ArrayList;
import java.util.List;
import java.util.TreeSet;

/** Bounded sample times, including the opening title, an early ingredient card and the end of the span. */
final class VideoTextSamples {
    static final int MAX_FRAMES = 24;
    /** Fixed offsets from the start: opening frame, title window and a typical early ingredient card. */
    private static final long[] EARLY = { 0, 1000, 2000, 5000 };
    static List<Long> times(long startMs, long endMs) {
        if (startMs < 0 || endMs <= startMs || endMs - startMs > 600000L) throw new IllegalArgumentException("Choose up to ten minutes of video.");
        long last = Math.max(startMs, endMs - 100);
        TreeSet<Long> times = new TreeSet<>();
        for (long offset : EARLY) times.add(Math.min(last, startMs + offset));
        int runners = MAX_FRAMES - EARLY.length;
        for (int index = 1; index <= runners; index++) {
            times.add(startMs + (last - startMs) * index / runners);
        }
        return new ArrayList<>(times);
    }
}
