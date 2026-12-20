package app.reelcipe.cookbook;

import org.junit.Test;
import java.util.Arrays;
import java.util.List;
import static org.junit.Assert.*;

public class VideoCoverRankingTest {
    @Test public void ranksLowTextFramesFirstAndKeepsThreeDistinctCovers() {
        List<VideoCoverRanking.Candidate> candidates = Arrays.asList(
            new VideoCoverRanking.Candidate("title", VideoCoverRanking.textScore("EASY DINNER", .12), 0),
            new VideoCoverRanking.Candidate("clean-first", 0, 1),
            new VideoCoverRanking.Candidate("small-caption", VideoCoverRanking.textScore("Yum", .01), 2),
            new VideoCoverRanking.Candidate("clean-second", 0, 3),
            new VideoCoverRanking.Candidate("clean-first", 0, 4),
            new VideoCoverRanking.Candidate("text-card", VideoCoverRanking.textScore("Ingredients 2 cups flour Instructions Mix and bake.", .35), 5)
        );
        assertEquals(Arrays.asList("clean-first", "clean-second", "small-caption"), VideoCoverRanking.select(candidates));
    }

    @Test public void usesLeastTextFramesWhenEveryFrameHasText() {
        List<VideoCoverRanking.Candidate> candidates = Arrays.asList(
            new VideoCoverRanking.Candidate("heavy-card", 240, 0),
            new VideoCoverRanking.Candidate("light-card", 30, 1),
            new VideoCoverRanking.Candidate("medium-card", 90, 2),
            new VideoCoverRanking.Candidate("other-card", 150, 3)
        );
        assertEquals(Arrays.asList("light-card", "medium-card", "other-card"), VideoCoverRanking.select(candidates));
    }

    @Test public void givesUnreadableFramesTheFallbackPlace() {
        List<VideoCoverRanking.Candidate> candidates = Arrays.asList(
            new VideoCoverRanking.Candidate("unreadable", VideoCoverRanking.UNKNOWN_TEXT, 0),
            new VideoCoverRanking.Candidate("captioned", 40, 1),
            new VideoCoverRanking.Candidate("clean", 0, 2)
        );
        assertEquals(Arrays.asList("clean", "captioned", "unreadable"), VideoCoverRanking.select(candidates));
    }

    @Test public void textScoreFavorsNoTextAndPenalizesWideTextAreas() {
        assertEquals(0, VideoCoverRanking.textScore("", 0));
        assertEquals(0, VideoCoverRanking.textScore(" \n\t", 0));
        assertEquals(0, VideoCoverRanking.textScore(null, 0));
        int small = VideoCoverRanking.textScore("Dinner", .002);
        int largeTitle = VideoCoverRanking.textScore("Dinner", .15);
        int card = VideoCoverRanking.textScore("Ingredients 2 cups flour 1 cup milk Instructions Mix and bake.", .25);
        assertTrue(small < largeTitle);
        assertTrue(largeTitle < card);
        assertEquals("Negative text area is ignored", VideoCoverRanking.textScore("Hi", -2), VideoCoverRanking.textScore("Hi", 0));
        assertEquals("Full-screen text is capped", 400 + 2, VideoCoverRanking.textScore("Hi", 2));
    }

    @Test public void stopsEarlyOnlyWithThreeDistinctTextFreeFrames() {
        assertFalse(VideoCoverRanking.hasEnoughTextFree(Arrays.asList(
            new VideoCoverRanking.Candidate("clean", 0, 0),
            new VideoCoverRanking.Candidate("clean", 0, 1),
            new VideoCoverRanking.Candidate("captioned", 20, 2)
        )));
        assertTrue(VideoCoverRanking.hasEnoughTextFree(Arrays.asList(
            new VideoCoverRanking.Candidate("clean-1", 0, 0),
            new VideoCoverRanking.Candidate("captioned", 20, 1),
            new VideoCoverRanking.Candidate("clean-2", 0, 2),
            new VideoCoverRanking.Candidate("clean-3", 0, 3)
        )));
    }

    @Test public void returnsEveryDistinctFallbackWhenFewerThanThreeWereMeasured() {
        List<VideoCoverRanking.Candidate> candidates = Arrays.asList(
            new VideoCoverRanking.Candidate("only", 30, 0),
            new VideoCoverRanking.Candidate("only", 0, 1),
            null,
            new VideoCoverRanking.Candidate("", 0, 2),
            new VideoCoverRanking.Candidate(null, 0, 3)
        );
        assertEquals(Arrays.asList("only"), VideoCoverRanking.select(candidates));
        assertTrue(VideoCoverRanking.select(Arrays.asList()).isEmpty());
    }

    @Test public void unreadableFallbacksKeepTheirSpreadOutOrder() {
        List<VideoCoverRanking.Candidate> candidates = Arrays.asList(
            new VideoCoverRanking.Candidate("first", VideoCoverRanking.UNKNOWN_TEXT, 0),
            new VideoCoverRanking.Candidate("second", VideoCoverRanking.UNKNOWN_TEXT, 1),
            new VideoCoverRanking.Candidate("third", VideoCoverRanking.UNKNOWN_TEXT, 2),
            new VideoCoverRanking.Candidate("fourth", VideoCoverRanking.UNKNOWN_TEXT, 3)
        );
        assertEquals(Arrays.asList("first", "second", "third"), VideoCoverRanking.select(candidates));
    }

    @Test public void deadlineKeepsCollectingFallbacksUntilThreeDistinctChoicesExist() {
        List<VideoCoverRanking.Candidate> two = Arrays.asList(
            new VideoCoverRanking.Candidate("one", 40, 0),
            new VideoCoverRanking.Candidate("two", 50, 1)
        );
        assertFalse("Before the deadline, more frames can still be measured", VideoCoverRanking.shouldStop(two, true));
        assertFalse("After the deadline, two choices are not enough", VideoCoverRanking.shouldStop(two, false));
        List<VideoCoverRanking.Candidate> duplicates = Arrays.asList(
            new VideoCoverRanking.Candidate("one", 40, 0),
            new VideoCoverRanking.Candidate("one", 50, 1),
            new VideoCoverRanking.Candidate("two", 60, 2)
        );
        assertFalse(VideoCoverRanking.shouldStop(duplicates, false));
        List<VideoCoverRanking.Candidate> three = Arrays.asList(
            new VideoCoverRanking.Candidate("one", 40, 0),
            new VideoCoverRanking.Candidate("two", 50, 1),
            new VideoCoverRanking.Candidate("three", 60, 2)
        );
        assertTrue(VideoCoverRanking.shouldStop(three, false));
        assertFalse("Before the deadline, three captioned frames are still measured", VideoCoverRanking.shouldStop(three, true));
    }
}
