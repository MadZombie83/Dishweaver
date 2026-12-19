package app.reelcipe.cookbook;

import org.junit.Test;
import static org.junit.Assert.*;

public class TikTokPostsTest {
    @Test public void buildsOnlyOfficialPlayersFromResolvedPostIds() throws Exception {
        assertEquals("7692448094889282830", TikTokPosts.id("https://www.tiktok.com/@mamasdownsouthkitchen/video/7692448094889282830"));
        assertEquals("https://www.tiktok.com/player/v1/7674756229922589966?description=1&autoplay=0&muted=1&rel=0", TikTokPosts.player("https://www.tiktok.com/@cnatiff2011/photo/7674756229922589966?tracking=value"));
        for (String url : new String[] {"https://www.tiktok.com/t/ZTyxLCtYW/", "https://www.facebook.com/reel/123", "https://www.tiktok.com/@cook/video/../secret", "https://www.tiktok.com/@cook/video/123", "http://www.tiktok.com/@cook/video/7692448094889282830", "https://evil.test/@cook/video/7692448094889282830"}) {
            try { TikTokPosts.player(url); fail("Accepted unsafe post: " + url); } catch (Exception expected) {}
        }
    }
    @Test public void pinsNavigationToTheSelectedPlayer() {
        String id = "7674756229922589966";
        assertTrue(TikTokPosts.isPlayer("https://www.tiktok.com/player/v1/" + id + "?description=1", id));
        for (String url : new String[] {"https://www.tiktok.com/player/v1/1111111111111111111", "https://www.tiktok.com/@cook", "https://evil.test/player/v1/" + id, "https://www.tiktok.com:8080/player/v1/" + id, "https://user:password@www.tiktok.com/player/v1/" + id, "javascript:alert(1)"}) assertFalse(TikTokPosts.isPlayer(url, id));
    }
}
