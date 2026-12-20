package app.reelcipe.cookbook;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.util.Locale;

/**
 * Downloads the public slide images a TikTok photo post publishes in its page data, so the
 * phone can read printed recipe cards without the embedded player. Only TikTok's public CDN
 * hosts are accepted, and each download is bounded before it is decoded for on-device OCR.
 */
final class PostImages {
    static final int MAX_IMAGES = 20;
    static final long MAX_DOWNLOAD = 8000000L;
    private static final String[] HOSTS = {
        "tiktokcdn.com", "tiktokcdn-us.com", "tiktokcdn-eu.com", "tiktokv.com", "tiktokv.us",
        "ibytedtos.com", "byteoversea.com", "tiktok.com"
    };

    private PostImages() { }

    static URI checked(Object input) {
        if (!(input instanceof String)) throw new IllegalArgumentException("Unsupported slide address");
        String value = (String) input;
        if (value.length() > 2000) throw new IllegalArgumentException("Unsupported slide address");
        URI uri;
        try { uri = new URI(value); } catch (Exception e) { throw new IllegalArgumentException("Unsupported slide address"); }
        String host = uri.getHost();
        if (!"https".equalsIgnoreCase(uri.getScheme()) || host == null || uri.getUserInfo() != null
            || (uri.getPort() != -1 && uri.getPort() != 443)) throw new IllegalArgumentException("Unsupported slide address");
        String lower = host.toLowerCase(Locale.ROOT);
        boolean allowed = false;
        for (String name : HOSTS) if (lower.equals(name) || lower.endsWith("." + name)) { allowed = true; break; }
        if (!allowed) throw new IllegalArgumentException("Unsupported slide address");
        return uri;
    }

    static Bitmap download(String address, String userAgent) throws Exception {
        URI uri = checked(address);
        long deadline = System.currentTimeMillis() + 12000;
        for (int redirects = 0; redirects <= 3; redirects++) {
            int remaining = (int) (deadline - System.currentTimeMillis());
            if (remaining <= 0) throw new IllegalStateException("Timed out");
            HttpURLConnection connection = PublicPages.open(uri);
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(Math.min(remaining, 6000));
            connection.setReadTimeout(Math.min(remaining, 6000));
            connection.setRequestProperty("User-Agent", userAgent);
            connection.setRequestProperty("Accept", "image/jpeg,image/png,image/webp");
            connection.setRequestProperty("Referer", "https://www.tiktok.com/");
            try {
                int status = connection.getResponseCode();
                if (status >= 300 && status < 400) {
                    String location = connection.getHeaderField("Location");
                    if (location == null) throw new IllegalStateException("Missing redirect");
                    uri = checked(uri.resolve(location).toString());
                    continue;
                }
                String type = connection.getContentType();
                if (status < 200 || status >= 300 || type == null || !type.toLowerCase(Locale.ROOT).startsWith("image/")) throw new IllegalStateException("Unavailable slide");
                if (connection.getContentLengthLong() > MAX_DOWNLOAD) throw new IllegalStateException("Slide is too large");
                byte[] bytes;
                try (InputStream input = connection.getInputStream(); ByteArrayOutputStream buffer = new ByteArrayOutputStream()) {
                    byte[] chunk = new byte[8192];
                    int count;
                    while ((count = input.read(chunk)) != -1) {
                        if (buffer.size() + count > MAX_DOWNLOAD || System.currentTimeMillis() > deadline) throw new IllegalStateException("Slide limit reached");
                        buffer.write(chunk, 0, count);
                    }
                    bytes = buffer.toByteArray();
                }
                return decode(bytes);
            } finally { connection.disconnect(); }
        }
        throw new IllegalStateException("Too many redirects");
    }

    /** Decodes bounded image bytes, sampling large photos down to a size fit for printed-text OCR. */
    static Bitmap decode(byte[] bytes) {
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(bytes, 0, bytes.length, bounds);
        int sample;
        try { sample = ImageTextReader.sampleSize(bounds.outWidth, bounds.outHeight); }
        catch (IllegalArgumentException e) { return null; }
        BitmapFactory.Options options = new BitmapFactory.Options();
        options.inSampleSize = sample;
        return BitmapFactory.decodeByteArray(bytes, 0, bytes.length, options);
    }
}
