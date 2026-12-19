package app.reelcipe.cookbook;

import org.junit.Test;
import static org.junit.Assert.*;

public class SourceUrlsTest {
    @Test public void allowsSocialPostsAndAnyPublicRecipePage() throws Exception {
        assertEquals("www.facebook.com", SourceUrls.checked("https://www.facebook.com/reel/1391181503208596").getHost());
        assertEquals("fb.watch", SourceUrls.checked("https://fb.watch/test/").getHost());
        // A recipe can live on any public site, so its own host is accepted.
        assertEquals("www.allrecipes.com", SourceUrls.checked("https://www.allrecipes.com/recipe/123/best-chili/").getHost());
        assertEquals("smittenkitchen.com", SourceUrls.checked("https://smittenkitchen.com/2020/01/a-soup/").getHost());
        assertEquals("images.media-allrecipes.com", SourceUrls.checked("https://images.media-allrecipes.com/photo.jpg").getHost());
    }

    @Test public void refusesDevicePrivateAndMalformedAddresses() throws Exception {
        for (String url : new String[] {
            "http://allrecipes.com/recipe/123/",
            "https://127.0.0.1/recipe/123",
            "https://192.168.1.20/recipe/123",
            "https://localhost/recipe/123",
            "https://printer.local/recipe/123",
            "https://mybox.internal/recipe/123",
            "https://intranet/recipe/123",
            "https://[::1]/recipe/123",
            "https://user:secret@allrecipes.com/recipe/123",
            "https://allrecipes.com:8080/recipe/123",
            "file:///etc/passwd",
            "javascript:alert(1)",
        }) {
            try { SourceUrls.checked(url); fail("Accepted unsafe URL: " + url); } catch (IllegalArgumentException expected) {}
        }
    }

    @Test public void facebookPagesUseThePublicCrawlerAgent() throws Exception {
        java.net.URI reel = SourceUrls.checked("https://www.facebook.com/reel/1640384154532942/");
        assertEquals(SourceUrls.FACEBOOK_CRAWLER_AGENT, SourceUrls.fetchAgent(reel, "phone"));
        assertEquals("phone", SourceUrls.fetchAgent(SourceUrls.checked("https://www.allrecipes.com/recipe/123/"), "phone"));
        assertTrue(SourceUrls.facebookPost("https://www.facebook.com/share/r/1KbsDZKRiP/"));
        assertTrue(SourceUrls.facebookPost("https://www.facebook.com/reel/1640384154532942/"));
        assertTrue(SourceUrls.facebookPost("https://www.facebook.com/watch/?v=1640384154532942"));
        for (String url : new String[] {"https://www.facebook.com/cook/", "https://www.facebook.com/watch/", "https://www.instagram.com/reel/abc/", "https://facebook.com.evil.test/reel/1640384154532942/"}) {
            assertFalse(url, SourceUrls.facebookPost(url));
        }
    }

    @Test public void revalidatesRedirects() throws Exception {
        java.net.URI start = SourceUrls.checked("https://www.allrecipes.com/recipe/123/");
        assertEquals("www.allrecipes.com", SourceUrls.checked(start.resolve("/recipe/456/").toString()).getHost());
        // A site may redirect to another public page, but never to the device or in clear text.
        assertEquals("www.example.com", SourceUrls.checked(start.resolve("https://www.example.com/recipe").toString()).getHost());
        for (String redirect : new String[] {"http://www.example.com/recipe", "https://192.168.1.5/recipe", "https://localhost/recipe"}) {
            try { SourceUrls.checked(start.resolve(redirect).toString()); fail("Accepted unsafe redirect: " + redirect); } catch (IllegalArgumentException expected) {}
        }
    }
}
