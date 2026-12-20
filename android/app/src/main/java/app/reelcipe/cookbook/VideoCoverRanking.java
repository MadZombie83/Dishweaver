package app.reelcipe.cookbook;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/** Orders distinct video frames so covers with little or no on-screen text come first. */
final class VideoCoverRanking {
    static final int UNKNOWN_TEXT = Integer.MAX_VALUE;
    private static final int AREA_WEIGHT = 400;

    static final class Candidate {
        final String cover;
        final int textScore;
        final int order;
        Candidate(String cover, int textScore, int order) {
            this.cover = cover;
            this.textScore = textScore;
            this.order = order;
        }
    }

    /** Lower is better: non-space characters plus weighted screen area covered by text blocks. */
    static int textScore(String text, double coveredFraction) {
        int characters = 0;
        if (text != null) {
            for (int index = 0; index < text.length(); index++) {
                if (!Character.isWhitespace(text.charAt(index))) characters++;
            }
        }
        double area = Double.isFinite(coveredFraction) ? Math.max(0d, Math.min(1d, coveredFraction)) : 0d;
        return characters + (int) Math.round(area * AREA_WEIGHT);
    }

    private static boolean valid(Candidate candidate) {
        return candidate != null && candidate.cover != null && !candidate.cover.isEmpty();
    }

    static List<String> select(List<Candidate> candidates) {
        List<Candidate> ranked = new ArrayList<>();
        for (Candidate candidate : candidates) if (valid(candidate)) ranked.add(candidate);
        ranked.sort(Comparator.comparingInt((Candidate candidate) -> candidate.textScore)
            .thenComparingInt(candidate -> candidate.order));
        List<String> covers = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (Candidate candidate : ranked) {
            if (covers.size() >= VideoCoverSamples.COUNT) break;
            if (seen.add(candidate.cover)) covers.add(candidate.cover);
        }
        return covers;
    }

    /** True once enough distinct frames have no recognized text, so later samples cannot improve the list. */
    static boolean hasEnoughTextFree(List<Candidate> candidates) {
        Set<String> seen = new HashSet<>();
        int count = 0;
        for (Candidate candidate : candidates) {
            if (!valid(candidate) || candidate.textScore != 0) continue;
            if (seen.add(candidate.cover) && ++count >= VideoCoverSamples.COUNT) return true;
        }
        return false;
    }

    /**
     * Stops after three distinct text-free frames. After the time limit, keeps fallback frames
     * until three distinct choices exist so a slow OCR pass rarely leaves fewer than three options.
     */
    static boolean shouldStop(List<Candidate> candidates, boolean timeLeft) {
        if (hasEnoughTextFree(candidates)) return true;
        if (timeLeft) return false;
        Set<String> seen = new HashSet<>();
        for (Candidate candidate : candidates) if (valid(candidate)) seen.add(candidate.cover);
        return seen.size() >= VideoCoverSamples.COUNT;
    }
}
