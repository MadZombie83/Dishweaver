package app.reelcipe.cookbook;

import org.junit.Test;
import static org.junit.Assert.*;

public class SourceAudioTest {
    @Test public void aLongSourceIsAllowedOnlyWhenARecipeWindowWasSelected() {
        SourceAudio.checkDuration(33*60000L,true);
        SourceAudio.checkDuration(600000L,false);
        for(long duration : new long[]{0,-1,7200001L}) {
            try { SourceAudio.checkDuration(duration,true); fail("Accepted invalid source duration"); }
            catch(IllegalArgumentException expected) { }
        }
        try { SourceAudio.checkDuration(33*60000L,false); fail("Accepted unbounded long video"); }
        catch(IllegalArgumentException expected) { }
    }
    @Test public void keepsOnlyHeaderSafeCookiePairs() {
        assertEquals("ttwid=1; msToken=2; tt_chain_token=3", SourceAudio.cleanCookies("ttwid=1; msToken=2; tt_chain_token=3"));
        assertEquals("ttwid=1; Path=/", SourceAudio.cleanCookies(" ttwid=1 ; Path=/; HttpOnly"));
        assertEquals("", SourceAudio.cleanCookies(null));
        assertEquals("", SourceAudio.cleanCookies("; ; novalue; =empty; bad\nvalue=1; evil name=1"));
        assertTrue(SourceAudio.cleanCookies(("a=" + "b".repeat(700) + "; ").repeat(20)).length() <= 4096);
    }

    @Test public void facebookReelsRefuseATikTokSessionAndReferToFacebook() throws Exception {
        assertEquals("https://www.facebook.com/", SourceAudio.referer("https://www.facebook.com/share/r/1KbsDZKRiP/"));
        assertEquals("https://www.facebook.com/", SourceAudio.referer("https://www.facebook.com/reel/1640384154532942/"));
        assertEquals("https://www.tiktok.com/", SourceAudio.referer("https://evil.test/reel/1640384154532942/"));
        assertEquals("video.fpit1-1.fna.fbcdn.net", SourceAudio.checked("https://video.fpit1-1.fna.fbcdn.net/o1/v/t2/f2/m412/a.mp4").getHost());
        try { SourceAudio.checked("https://evil.test/a.mp4"); fail("Accepted a foreign media host"); } catch (IllegalArgumentException expected) { }
    }

    @Test public void refersOnlyToThePublicPostPage() {
        assertEquals("https://www.tiktok.com/@tay_hoop/video/7709269937243606303",
            SourceAudio.referer("https://www.tiktok.com/@tay_hoop/video/7709269937243606303?_r=1&_t=ZT-9BWGEOEXLlG"));
        assertEquals("https://www.tiktok.com/@cook/photo/7674756229922589966",
            SourceAudio.referer("https://m.tiktok.com/@cook/photo/7674756229922589966/"));
        for (String url : new String[] {"https://www.tiktok.com/t/ZTPmakuWd/", "https://evil.test/@cook/video/7692448094889282830", "http://www.tiktok.com/@cook/video/7692448094889282830", "javascript:alert(1)", ""}) {
            assertEquals("https://www.tiktok.com/", SourceAudio.referer(url));
        }
    }
}
