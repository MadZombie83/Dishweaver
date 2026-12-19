package app.reelcipe.cookbook;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.util.Locale;

/**
 * Keeps a recipe's cover as a small JPEG held on this phone. A post's own image address expires,
 * so only the downscaled copy is ever returned or stored, and the address is never logged.
 */
final class CoverImage {
    static final int MAX_WIDTH = 720;
    static final long MAX_BYTES = 70000;
    private static final long MAX_DOWNLOAD = 4000000L;
    private static final String PREFIX = "data:image/jpeg;base64,";

    static URI checked(Object input) {
        if (!(input instanceof String)) throw new IllegalArgumentException("Unsupported photo address");
        try { return SourceUrls.checked((String) input); }
        catch (Exception e) { throw new IllegalArgumentException("Unsupported photo address"); }
    }

    /** Returns a bounded JPEG data URL, or "" when the photo cannot be kept small enough. */
    static String dataUrl(Bitmap source) {
        if (source == null || source.getWidth() <= 0 || source.getHeight() <= 0) return "";
        int width = source.getWidth(), height = source.getHeight();
        double scale = Math.min(1d, (double) MAX_WIDTH / Math.max(width, height));
        Bitmap scaled = source;
        try {
            if (scale < 1d) {
                Bitmap resized = Bitmap.createScaledBitmap(source, Math.max(1, (int) (width * scale)), Math.max(1, (int) (height * scale)), true);
                if (resized != source) scaled = resized;
            }
            for (int quality = 72; quality >= 40; quality -= 8) {
                ByteArrayOutputStream output = new ByteArrayOutputStream();
                scaled.compress(Bitmap.CompressFormat.JPEG, quality, output);
                byte[] bytes = output.toByteArray();
                if (bytes.length <= MAX_BYTES) return PREFIX + Base64.encodeToString(bytes, Base64.NO_WRAP);
            }
            return "";
        } finally {
            if (scaled != source) scaled.recycle();
        }
    }

    static String download(String address, String userAgent) throws Exception {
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
            try {
                int status = connection.getResponseCode();
                if (status >= 300 && status < 400) {
                    String location = connection.getHeaderField("Location");
                    if (location == null) throw new IllegalStateException("Missing redirect");
                    uri = checked(uri.resolve(location).toString());
                    continue;
                }
                String type = connection.getContentType();
                if (status < 200 || status >= 300 || type == null || !type.toLowerCase(Locale.ROOT).startsWith("image/")) throw new IllegalStateException("Unavailable photo");
                if (connection.getContentLengthLong() > MAX_DOWNLOAD) throw new IllegalStateException("Photo is too large");
                byte[] bytes;
                try (InputStream input = connection.getInputStream(); ByteArrayOutputStream buffer = new ByteArrayOutputStream()) {
                    byte[] chunk = new byte[8192];
                    int count;
                    while ((count = input.read(chunk)) != -1) {
                        if (buffer.size() + count > MAX_DOWNLOAD || System.currentTimeMillis() > deadline) throw new IllegalStateException("Photo limit reached");
                        buffer.write(chunk, 0, count);
                    }
                    bytes = buffer.toByteArray();
                }
                BitmapFactory.Options bounds = new BitmapFactory.Options();
                bounds.inJustDecodeBounds = true;
                BitmapFactory.decodeByteArray(bytes, 0, bytes.length, bounds);
                if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return "";
                BitmapFactory.Options options = new BitmapFactory.Options();
                int sample = 1;
                while (Math.max(bounds.outWidth, bounds.outHeight) / (sample * 2) >= MAX_WIDTH) sample *= 2;
                options.inSampleSize = sample;
                Bitmap bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.length, options);
                if (bitmap == null) return "";
                try { return dataUrl(bitmap); } finally { bitmap.recycle(); }
            } finally {
                connection.disconnect();
            }
        }
        throw new IllegalStateException("Too many redirects");
    }
}
