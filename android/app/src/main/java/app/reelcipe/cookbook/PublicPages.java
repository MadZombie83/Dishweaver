package app.reelcipe.cookbook;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.Proxy;
import java.net.URI;
import java.net.URL;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;

/**
 * Adapter for existing bounded readers. OkHttp connects to the exact checked DNS
 * results, retaining its normal TLS trust/hostname checks. Redirects are checked
 * by the reader; proxies cannot move DNS resolution outside this policy.
 */
final class PublicPages {
    private static final OkHttpClient CLIENT = new OkHttpClient.Builder()
        .dns(host -> PublicAddresses.resolve(host, java.net.InetAddress::getAllByName))
        .proxy(Proxy.NO_PROXY)
        .followRedirects(false).followSslRedirects(false).build();

    private PublicPages() { }
    static HttpURLConnection open(URI uri) throws Exception {
        SourceUrls.checked(uri.toString());
        return new Connection(uri.toURL());
    }

    private static final class Connection extends HttpURLConnection {
        private Response response;
        Connection(URL url) { super(url); setInstanceFollowRedirects(false); }
        @Override public void connect() throws IOException {
            if (response != null) return;
            if (!"GET".equals(method)) throw new IOException("Only public GET requests are supported");
            Request.Builder request = new Request.Builder().url(url).get();
            for (Map.Entry<String, List<String>> header : getRequestProperties().entrySet()) {
                for (String value : header.getValue()) request.addHeader(header.getKey(), value);
            }
            response = CLIENT.newBuilder()
                .connectTimeout(getConnectTimeout(), TimeUnit.MILLISECONDS)
                .readTimeout(getReadTimeout(), TimeUnit.MILLISECONDS)
                .build().newCall(request.build()).execute();
            connected = true;
        }
        @Override public int getResponseCode() throws IOException { connect(); return response.code(); }
        @Override public InputStream getInputStream() throws IOException {
            connect();
            return response.body() == null ? new ByteArrayInputStream(new byte[0]) : response.body().byteStream();
        }
        @Override public String getHeaderField(String name) {
            try { connect(); return response.header(name); } catch (IOException e) { return null; }
        }
        @Override public Map<String, List<String>> getHeaderFields() {
            try { connect(); return response.headers().toMultimap(); } catch (IOException e) { return java.util.Collections.emptyMap(); }
        }
        @Override public long getContentLengthLong() {
            try { connect(); return response.body() == null ? -1 : response.body().contentLength(); } catch (IOException e) { return -1; }
        }
        @Override public String getContentType() { return getHeaderField("Content-Type"); }
        @Override public String getContentEncoding() { return getHeaderField("Content-Encoding"); }
        @Override public void disconnect() { if (response != null) response.close(); response = null; connected = false; }
        @Override public boolean usingProxy() { return false; }
    }
}
