package app.reelcipe.cookbook;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.Locale;

/**
 * Any public HTTPS page is allowed, so a recipe can be read from the site the cook pasted.
 * Device, loopback and private addresses are refused: the app must never fetch the phone's own network.
 */
final class SourceUrls {
    /** Facebook serves a post's public caption to its own link-preview crawler, not a browser. */
    static final String FACEBOOK_CRAWLER_AGENT = "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)";

    static boolean facebookHost(String host) {
        String value = host == null ? "" : host.toLowerCase(Locale.ROOT);
        return value.equals("facebook.com") || value.endsWith(".facebook.com") || value.equals("fb.watch");
    }

    static String fetchAgent(URI uri, String fallback) {
        return facebookHost(uri.getHost()) ? FACEBOOK_CRAWLER_AGENT : fallback;
    }

    /** A public Facebook reel or video post, as accepted by the media reader. */
    static boolean facebookPost(String input) {
        try {
            URI uri = checked(input);
            if (!facebookHost(uri.getHost())) return false;
            String path = uri.getRawPath() == null ? "" : uri.getRawPath();
            if ("fb.watch".equalsIgnoreCase(uri.getHost())) return path.length() > 1;
            return path.matches("/reel/\\d{10,25}/?") || path.matches("/share/[rv]/[^/]+/?")
                || path.matches("/videos/[^/]+/?") || (path.matches("/watch/?") && uri.getRawQuery() != null && uri.getRawQuery().contains("v="));
        } catch (Exception e) { return false; }
    }

    static URI checked(String input) throws URISyntaxException {
        URI uri = new URI(input);
        String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase(Locale.ROOT);
        if (input.length() > 2000 || !"https".equalsIgnoreCase(uri.getScheme()) || !publicHost(host)
            || uri.getUserInfo() != null || (uri.getPort() != -1 && uri.getPort() != 443)) {
            throw new IllegalArgumentException("Unsupported page address");
        }
        return uri;
    }

    private static boolean publicHost(String host) {
        if (host.isEmpty() || host.indexOf(':') >= 0 || host.indexOf('.') < 0 || !host.matches("[a-z0-9.-]+")) return false;
        return !host.equals("localhost") && !host.matches(".*\\.(local|internal|lan|home|arpa)") && !host.matches("(\\d{1,3}\\.){3}\\d{1,3}");
    }
}
