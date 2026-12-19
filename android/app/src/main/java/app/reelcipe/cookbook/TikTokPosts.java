package app.reelcipe.cookbook;

import java.net.URI;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class TikTokPosts {
    private static final Pattern POST = Pattern.compile("^/@[A-Za-z0-9_.-]+/(?:video|photo)/(\\d{10,25})/?$");
    static String id(String input) throws Exception {
        URI uri = SourceUrls.checked(input);
        if (!"www.tiktok.com".equals(uri.getHost()) && !"tiktok.com".equals(uri.getHost()) && !"m.tiktok.com".equals(uri.getHost())) throw new IllegalArgumentException("Not a TikTok post");
        Matcher match = POST.matcher(uri.getRawPath());
        if (!match.matches()) throw new IllegalArgumentException("A resolved TikTok post is required");
        return match.group(1);
    }
    static String player(String source) throws Exception {
        return "https://www.tiktok.com/player/v1/" + id(source) + "?description=1&autoplay=0&muted=1&rel=0";
    }
    static boolean isPlayer(String input, String id) {
        try {
            URI uri = new URI(input);
            return "https".equals(uri.getScheme()) && "www.tiktok.com".equals(uri.getHost()) && uri.getUserInfo() == null && uri.getPort() == -1 && ("/player/v1/" + id).equals(uri.getRawPath());
        } catch (Exception e) { return false; }
    }
}
