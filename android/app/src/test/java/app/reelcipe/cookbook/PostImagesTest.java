package app.reelcipe.cookbook;

import org.junit.Test;
import static org.junit.Assert.*;

public class PostImagesTest {
    @Test public void acceptsOnlyHttpsTikTokSlides() {
        assertEquals("p19-common-sign.tiktokcdn-us.com", PostImages.checked("https://p19-common-sign.tiktokcdn-us.com/tos-useast8-i-photomode-tx2/slide.jpeg?x=1").getHost());
        assertEquals("p16-common-sign.tiktokcdn.com", PostImages.checked("https://p16-common-sign.tiktokcdn.com/a.jpeg").getHost());
        for (String bad : new String[]{"http://p16-common-sign.tiktokcdn-us.com/a.jpeg", "https://evil.test/a.jpeg", "https://tiktokcdn-us.com.evil.test/a.jpeg", "https://user:pw@p16-common-sign.tiktokcdn-us.com/a.jpeg", "https://p16-common-sign.tiktokcdn-us.com:8443/a.jpeg", "https://127.0.0.1/a.jpeg", "https://p16-common-sign.tiktokcdn-us.com/" + "a".repeat(2000), null}) {
            try { PostImages.checked(bad); fail("Accepted " + bad); } catch (IllegalArgumentException expected) { }
        }
    }
}
