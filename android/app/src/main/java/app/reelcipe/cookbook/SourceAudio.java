package app.reelcipe.cookbook;

import android.content.Context;
import android.media.MediaCodec;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.media.MediaMetadataRetriever;
import android.media.MediaMuxer;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URISyntaxException;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Retrieves the media address a post already offered for download.
 * A playback address is never accepted on its own, and the file is kept only in private cache.
 */
final class SourceAudio {
    static final long MAX_BYTES = 150L * 1024 * 1024;
    static final long MAX_DURATION_MS = 600_000L;
    private static final Set<String> HOSTS = new HashSet<>(Arrays.asList(
        "tiktokcdn.com", "tiktokcdn-us.com", "tiktokcdn-eu.com", "tiktokv.com", "tiktokv.us",
        "ibytedtos.com", "byteoversea.com", "tiktok.com",
        "facebook.com", "fbcdn.net"
    ));

    static final class Media {
        final File file;
        final long bytes;
        final long durationMs;
        final String type;
        final boolean hasAudio;
        Media(File file, long bytes, long durationMs, String type, boolean hasAudio) {
            this.file = file; this.bytes = bytes; this.durationMs = durationMs; this.type = type; this.hasAudio = hasAudio;
        }
    }

    private SourceAudio() { }

    private static boolean isFacebook(String url) {
        try { return SourceUrls.facebookHost(checked(url).getHost()); }
        catch (Exception e) { return false; }
    }

    static URI checked(String input) throws URISyntaxException {
        URI uri = new URI(input);
        String host = uri.getHost();
        if (input.length() > 2000 || !"https".equalsIgnoreCase(uri.getScheme()) || host == null || uri.getUserInfo() != null
            || (uri.getPort() != -1 && uri.getPort() != 443)) throw new IllegalArgumentException("Unsupported media address");
        if (host.matches("[0-9.]+") || host.startsWith("[") || host.indexOf('.') < 0) throw new IllegalArgumentException("Unsupported media address");
        String lower = host.toLowerCase(Locale.ROOT);
        for (String allowed : HOSTS) if (lower.equals(allowed) || lower.endsWith("." + allowed)) return uri;
        throw new IllegalArgumentException("Unsupported media host");
    }

    static File newCacheFile(Context context) {
        return new File(context.getCacheDir(), "audio-" + UUID.randomUUID() + ".mp4");
    }

    static void delete(File file) {
        try { if (file != null && file.exists()) file.delete(); } catch (Exception ignored) { }
    }

    /** Removes private media left behind by an interrupted earlier run. */
    static void cleanStale(Context context) {
        File[] files = context.getCacheDir().listFiles();
        if (files == null) return;
        long now = System.currentTimeMillis();
        for (File file : files) {
            if (file.getName().startsWith("audio-") && now - file.lastModified() > 3600000L) file.delete();
        }
    }

    /**
     * Keeps only header-safe name=value pairs. Cookie attributes, control characters and
     * anything that is not a plain pair are dropped, and the result stays bounded.
     */
    static String cleanCookies(String raw) {
        if (raw == null) return "";
        StringBuilder clean = new StringBuilder();
        for (String part : raw.split(";")) {
            String pair = part.trim();
            int equals = pair.indexOf('=');
            if (equals <= 0 || equals == pair.length() - 1 || pair.length() > 1024) continue;
            boolean printable = true;
            for (int index = 0; index < pair.length(); index++) {
                char value = pair.charAt(index);
                if (value < 0x20 || value > 0x7e) { printable = false; break; }
            }
            if (!printable || !pair.substring(0, equals).matches("[A-Za-z0-9_\\-]+")) continue;
            if (clean.length() > 0) {
                if (clean.length() + pair.length() + 2 > 4096) break;
                clean.append("; ");
            } else if (pair.length() > 4096) break;
            clean.append(pair);
        }
        return clean.toString();
    }

    /** The only referrer ever sent: the public post page itself, else TikTok's public origin. */
    static String referer(String postUrl) {
        try {
            URI uri = checked(postUrl);
            String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase(Locale.ROOT);
            String path = uri.getRawPath() == null ? "" : uri.getRawPath();
            if (path.endsWith("/")) path = path.substring(0, path.length() - 1);
            // A Facebook reel's own page is the referrer its CDN expects; no session cookie is sent.
            if (SourceUrls.facebookHost(host)) return "https://www.facebook.com/";
            if ((host.equals("www.tiktok.com") || host.equals("tiktok.com") || host.equals("m.tiktok.com"))
                && path.matches("/@[A-Za-z0-9_.-]+/(?:video|photo)/\\d{10,25}")) return "https://www.tiktok.com" + path;
        } catch (Exception ignored) { }
        return "https://www.tiktok.com/";
    }

    /**
     * The anonymous session the public post page issues to every visitor. This app's own cookie
     * jar is read first; when it is empty the same public page is fetched once to collect the
     * cookies it sets. No account, login or other person's session is ever used.
     */
    static String pageSession(Context context, String postUrl, String userAgent) {
        try {
            String stored = android.webkit.CookieManager.getInstance().getCookie("https://www.tiktok.com");
            String clean = cleanCookies(stored);
            if (!clean.isEmpty()) return clean;
        } catch (Exception ignored) { }
        return fetchPageCookies(postUrl, userAgent);
    }

    private static String fetchPageCookies(String postUrl, String userAgent) {
        StringBuilder jar = new StringBuilder();
        try {
            URI uri = checked(postUrl);
            long deadline = System.currentTimeMillis() + 15000L;
            for (int redirects = 0; redirects <= 3; redirects++) {
                int remaining = (int) (deadline - System.currentTimeMillis());
                if (remaining <= 0) break;
                HttpURLConnection connection = PublicPages.open(uri);
                connection.setInstanceFollowRedirects(false);
                connection.setConnectTimeout(Math.min(remaining, 8000));
                connection.setReadTimeout(Math.min(remaining, 8000));
                connection.setRequestProperty("User-Agent", userAgent);
                connection.setRequestProperty("Accept", "text/html");
                try {
                    int status = connection.getResponseCode();
                    collectCookies(connection, jar);
                    if (status < 300 || status >= 400) break;
                    String location = connection.getHeaderField("Location");
                    if (location == null) break;
                    uri = checked(uri.resolve(location).toString());
                } finally { connection.disconnect(); }
            }
        } catch (Exception ignored) { }
        return cleanCookies(jar.toString());
    }

    /** Keeps only the pair from each Set-Cookie line, never its attributes. */
    private static void collectCookies(HttpURLConnection connection, StringBuilder jar) {
        Map<String, List<String>> headers = connection.getHeaderFields();
        if (headers == null) return;
        for (Map.Entry<String, List<String>> entry : headers.entrySet()) {
            if (entry.getKey() == null || !"set-cookie".equalsIgnoreCase(entry.getKey()) || entry.getValue() == null) continue;
            for (String value : entry.getValue()) {
                if (value == null) continue;
                int semicolon = value.indexOf(';');
                String pair = (semicolon < 0 ? value : value.substring(0, semicolon)).trim();
                if (pair.isEmpty()) continue;
                if (jar.length() > 0) jar.append("; ");
                jar.append(pair);
            }
        }
    }

    static Media download(Context context, String address, String userAgent, String postUrl) throws Exception {
        return download(context, address, userAgent, postUrl, false, false);
    }
    static Media download(Context context, String address, String userAgent, String postUrl, boolean allowVideoOnly, boolean selectedWindow) throws Exception {
        URI uri = checked(address);
        // The CDN expects the anonymous session its own public page issued, with that page as
        // the referrer. Both come from this app's own public page view; no login is involved.
        String referer = referer(postUrl);
        String cookies = isFacebook(postUrl) ? "" : pageSession(context, postUrl, userAgent);
        boolean refreshed = false;
        long deadline = System.currentTimeMillis() + 360000L;
        File target = newCacheFile(context);
        boolean complete = false;
        try {
            for (int redirects = 0; redirects <= 3; redirects++) {
                int remaining = (int) (deadline - System.currentTimeMillis());
                if (remaining <= 0) throw new IllegalStateException("The media download timed out.");
                HttpURLConnection connection = PublicPages.open(uri);
                connection.setInstanceFollowRedirects(false);
                connection.setConnectTimeout(Math.min(remaining, 15000));
                connection.setReadTimeout(Math.min(remaining, 20000));
                connection.setRequestProperty("User-Agent", userAgent);
                connection.setRequestProperty("Accept", "video/*,audio/*;q=0.9");
                connection.setRequestProperty("Referer", referer);
                if (!cookies.isEmpty()) connection.setRequestProperty("Cookie", cookies);
                try {
                    int status = connection.getResponseCode();
                    if (status >= 300 && status < 400) {
                        String location = connection.getHeaderField("Location");
                        if (location == null) throw new IllegalStateException("The media redirect had no destination.");
                        uri = checked(uri.resolve(location).toString());
                        continue;
                    }
                    if (status == 403 && !refreshed && !isFacebook(postUrl)) {
                        // A stored session may have aged out; take this page's session once more.
                        refreshed = true;
                        cookies = fetchPageCookies(postUrl, userAgent);
                        continue;
                    }
                    if (status == 403) throw new IllegalStateException((isFacebook(postUrl) ? "Facebook" : "TikTok") + " refused this post's media download (HTTP 403), so its audio wasn't read. The caption and slides were still used.");
                    if (status != 200) throw new IllegalStateException("The post's media wasn't available (HTTP " + status + ").");
                    String type = connection.getContentType() == null ? "" : connection.getContentType().split(";")[0].trim().toLowerCase(Locale.ROOT);
                    if (!(type.startsWith("video/") || type.startsWith("audio/") || type.equals("application/octet-stream"))) {
                        throw new IllegalArgumentException("The post offered something other than audio or video.");
                    }
                    long declared = connection.getContentLengthLong();
                    if (declared > MAX_BYTES) throw new IllegalArgumentException("The post's audio is larger than 150 MB.");
                    long written = 0;
                    try (InputStream input = connection.getInputStream(); FileOutputStream output = new FileOutputStream(target)) {
                        byte[] chunk = new byte[16384];
                        int count;
                        while ((count = input.read(chunk)) != -1) {
                            written += count;
                            if (written > MAX_BYTES) throw new IllegalArgumentException("The post's audio is larger than 150 MB.");
                            if (System.currentTimeMillis() > deadline) throw new IllegalStateException("The media download timed out.");
                            output.write(chunk, 0, count);
                        }
                    }
                    if (written < 1024) throw new IllegalArgumentException("The post offered an empty media file.");
                    MediaInfo info = inspect(target, type, allowVideoOnly, selectedWindow);
                    complete = true;
                    return new Media(target, written, info.durationMs, type, info.hasAudio);
                } finally {
                    connection.disconnect();
                }
            }
            throw new IllegalStateException("The media link redirected too many times.");
        } finally {
            if (!complete) delete(target);
        }
    }

    /**
     * Copies only the chosen span of the audio track into a private file, without re-encoding.
     * Used when one video holds several recipes and only one of them should be read.
     */
    static File extractRange(Context context, File source, long startMs, long endMs) throws Exception {
        MediaExtractor extractor = new MediaExtractor();
        MediaMuxer muxer = null;
        File target = new File(context.getCacheDir(), "audio-range-" + UUID.randomUUID() + ".m4a");
        boolean complete = false;
        try {
            extractor.setDataSource(source.getAbsolutePath());
            int track = -1;
            for (int index = 0; index < extractor.getTrackCount(); index++) {
                MediaFormat format = extractor.getTrackFormat(index);
                String mime = format.getString(MediaFormat.KEY_MIME);
                if (mime != null && mime.startsWith("audio/")) { track = index; break; }
            }
            if (track < 0) throw new IllegalArgumentException("This post's file has no audio track to transcribe.");
            extractor.selectTrack(track);
            muxer = new MediaMuxer(target.getAbsolutePath(), MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
            int output = muxer.addTrack(extractor.getTrackFormat(track));
            muxer.start();
            long startUs = Math.max(0, startMs) * 1000L;
            long endUs = Math.max(startUs, endMs * 1000L);
            extractor.seekTo(startUs, MediaExtractor.SEEK_TO_PREVIOUS_SYNC);
            java.nio.ByteBuffer buffer = java.nio.ByteBuffer.allocateDirect(512 * 1024);
            MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
            int written = 0;
            while (true) {
                int size = extractor.readSampleData(buffer, 0);
                if (size < 0) break;
                long time = extractor.getSampleTime();
                if (time > endUs) break;
                if (time >= startUs) {
                    info.offset = 0; info.size = size; info.presentationTimeUs = time - startUs;
                    info.flags = (extractor.getSampleFlags() & MediaExtractor.SAMPLE_FLAG_SYNC) != 0 ? MediaCodec.BUFFER_FLAG_KEY_FRAME : 0;
                    muxer.writeSampleData(output, buffer, info);
                    written++;
                }
                if (!extractor.advance()) break;
            }
            if (written == 0) throw new IllegalArgumentException("No audio was found in that part of the post.");
            complete = true;
            return target;
        } finally {
            try { if (muxer != null) muxer.stop(); } catch (Exception ignored) { }
            try { if (muxer != null) muxer.release(); } catch (Exception ignored) { }
            try { extractor.release(); } catch (Exception ignored) { }
            if (!complete) delete(target);
        }
    }

    static final class MediaInfo {
        final long durationMs;
        final boolean hasAudio;
        MediaInfo(long durationMs, boolean hasAudio) { this.durationMs = durationMs; this.hasAudio = hasAudio; }
    }
    static void checkDuration(long duration, boolean selectedWindow) {
        if (duration <= 0) throw new IllegalArgumentException("The downloaded media has no readable duration.");
        // The original file can be longer than the chosen ten-minute recipe window.
        if (duration > (selectedWindow ? 7200000L : MAX_DURATION_MS)) throw new IllegalArgumentException(selectedWindow
            ? "Choose a source video no longer than two hours."
            : "The video is longer than ten minutes. Choose a shorter start and end time.");
    }
    /** Verifies the container and tracks before decoding; silent video is valid OCR input. */
    static MediaInfo inspect(File file, String type, boolean allowVideoOnly, boolean selectedWindow) throws Exception {
        if (!type.startsWith("audio/")) {
            byte[] head = new byte[12];
            int read;
            try (InputStream input = new java.io.FileInputStream(file)) { read = input.read(head); }
            boolean ftyp = read == 12 && head[4] == 'f' && head[5] == 't' && head[6] == 'y' && head[7] == 'p';
            if (!ftyp) throw new IllegalArgumentException("The downloaded file isn't a supported video container.");
        }
        MediaMetadataRetriever retriever = new MediaMetadataRetriever();
        long duration;
        try {
            retriever.setDataSource(file.getAbsolutePath());
            String raw = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION);
            duration = raw == null ? 0 : Long.parseLong(raw);
        } finally {
            try { retriever.release(); } catch (Exception ignored) { }
        }
        checkDuration(duration, selectedWindow);
        MediaExtractor extractor = new MediaExtractor();
        boolean audio = false, video = false;
        try {
            extractor.setDataSource(file.getAbsolutePath());
            for (int index = 0; index < extractor.getTrackCount(); index++) {
                MediaFormat format = extractor.getTrackFormat(index);
                String mime = format.getString(MediaFormat.KEY_MIME);
                if (mime != null && mime.startsWith("audio/")) audio = true;
                if (mime != null && mime.startsWith("video/")) video = true;
            }
        } finally {
            try { extractor.release(); } catch (Exception ignored) { }
        }
        if (!audio && !(allowVideoOnly && video)) throw new IllegalArgumentException("This post's file has no audio track to transcribe.");
        return new MediaInfo(duration, audio);
    }
}
