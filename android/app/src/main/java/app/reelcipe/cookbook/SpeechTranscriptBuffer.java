package app.reelcipe.cookbook;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/** A bounded, contiguous transcript prefix. Reaching a bound never means completion. */
public final class SpeechTranscriptBuffer {
    private final int characterLimit, segmentLimit;
    private final List<String> segments = new ArrayList<>();
    private final List<Long> starts = new ArrayList<>();
    private int characters;
    private boolean truncated;

    public SpeechTranscriptBuffer(int characterLimit, int segmentLimit) {
        if (characterLimit < 1 || segmentLimit < 1) throw new IllegalArgumentException("Positive transcript limits required");
        this.characterLimit = characterLimit;
        this.segmentLimit = segmentLimit;
    }
    public boolean add(String raw, long startMs) {
        String text = raw == null ? "" : raw.trim();
        if (text.isEmpty()) return !truncated;
        if (truncated) return false;
        int size = characters + (segments.isEmpty() ? 0 : 1) + text.length();
        if (segments.size() >= segmentLimit || size > characterLimit) { truncated = true; return false; }
        segments.add(text); starts.add(Math.max(0, startMs)); characters = size;
        return true;
    }
    public boolean isTruncated() { return truncated; }
    public boolean isComplete(boolean engineCompleted) { return engineCompleted && !truncated; }
    public List<String> getSegments() { return Collections.unmodifiableList(segments); }
    public List<Long> getStarts() { return Collections.unmodifiableList(starts); }
}
