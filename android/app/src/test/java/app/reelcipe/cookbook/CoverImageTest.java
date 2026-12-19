package app.reelcipe.cookbook;

import org.junit.Test;
import static org.junit.Assert.*;

public class CoverImageTest {
    @Test public void allowsHttpsPostAndRecipeSiteImages() {
        assertEquals("p16-sign.tiktokcdn-us.com", CoverImage.checked("https://p16-sign.tiktokcdn-us.com/obj/cover.jpeg").getHost());
        assertEquals("scontent.cdninstagram.com", CoverImage.checked("https://scontent.cdninstagram.com/photo.jpg").getHost());
        // A recipe page's own photo can sit on its site or its image CDN.
        assertEquals("images.media-allrecipes.com", CoverImage.checked("https://images.media-allrecipes.com/userphotos/123.jpg").getHost());
    }

    @Test public void rejectsCredentialsOtherPortsDeviceAddressesAndPlainHttp() {
        for (String url : new String[] {
            "http://p16-sign.tiktokcdn-us.com/cover.jpeg",
            "https://127.0.0.1/cover.jpeg",
            "https://192.168.1.20/cover.jpeg",
            "https://localhost/cover.jpeg",
            "https://printer.local/cover.jpeg",
            "https://user:secret@p16-sign.tiktokcdn-us.com/cover.jpeg",
            "https://p16-sign.tiktokcdn-us.com:8080/cover.jpeg",
            "data:image/jpeg;base64,AAAA",
        }) {
            try { CoverImage.checked(url); fail("Accepted unsafe photo address: " + url); } catch (IllegalArgumentException expected) {}
        }
    }

    @Test public void revalidatesPhotoRedirects() {
        java.net.URI start = CoverImage.checked("https://images.media-allrecipes.com/userphotos/123.jpg");
        assertEquals("images.media-allrecipes.com", CoverImage.checked(start.resolve("/userphotos/456.jpg").toString()).getHost());
        for (String redirect : new String[] {"http://images.media-allrecipes.com/x.jpg", "https://127.0.0.1/x.jpg", "https://printer.local/x.jpg"}) {
            try { CoverImage.checked(start.resolve(redirect).toString()); fail("Accepted unsafe redirect: " + redirect); } catch (IllegalArgumentException expected) {}
        }
    }
}
