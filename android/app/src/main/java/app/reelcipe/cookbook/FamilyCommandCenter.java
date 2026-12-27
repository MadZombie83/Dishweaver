package app.reelcipe.cookbook;

import android.content.Context;
import android.content.SharedPreferences;
import com.getcapacitor.JSObject;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

/**
 * Talks only to the household's own Family Command Center server. The sign-in session is
 * kept in app-private preferences; the password itself is never stored. Requests carry the
 * household origin, which is what FCC's CSRF guard expects.
 */
final class FamilyCommandCenter {
    private static final String PREFS = "fcc";
    private static final String KEY_BASE = "baseUrl";
    /** Older releases stored this session token in plaintext; it is moved once and removed. */
    private static final String LEGACY_KEY_TOKEN = "token";
    private static final int LIMIT = 1_500_000;

    private FamilyCommandCenter() {}

    /** Reads the session token from Keystore-backed storage; migrates an older plaintext value once. */
    private static String sessionToken(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String legacy = prefs.getString(LEGACY_KEY_TOKEN, "");
        try {
            String secure = SecureTokenStore.load(context, SecureTokenStore.SLOT_FCC_SESSION);
            if (secure != null && !secure.isEmpty()) {
                if (!legacy.isEmpty()) prefs.edit().remove(LEGACY_KEY_TOKEN).apply();
                return secure;
            }
        } catch (Exception ignored) {
            // Unreadable ciphertext was already removed; require a fresh sign-in instead of crashing.
            prefs.edit().remove(LEGACY_KEY_TOKEN).apply();
            return "";
        }
        if (legacy.isEmpty()) return "";
        try {
            SecureTokenStore.save(context, SecureTokenStore.SLOT_FCC_SESSION, legacy);
            prefs.edit().remove(LEGACY_KEY_TOKEN).apply();
            return legacy;
        } catch (Exception e) {
            // Never keep a bearer token in plaintext when it cannot be protected.
            prefs.edit().remove(LEGACY_KEY_TOKEN).apply();
            return "";
        }
    }

    static JSObject status(Context context) throws Exception {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String base = prefs.getString(KEY_BASE, "");
        String token = sessionToken(context);
        JSObject data = new JSObject();
        if (base.isEmpty()) { data.put("configured", false); data.put("connected", false); return data; }
        data.put("configured", true); data.put("baseUrl", base);
        if (token.isEmpty()) { data.put("connected", false); return data; }
        Response response = request(URI.create(base), "GET", "/api/auth/session", null, token);
        JSONObject body = response.body;
        if (response.status == 401 || response.status == 403 || !body.optBoolean("authenticated", false)) {
            prefs.edit().remove(LEGACY_KEY_TOKEN).apply();
            SecureTokenStore.clear(context, SecureTokenStore.SLOT_FCC_SESSION);
            data.put("connected", false);
            data.put("expired", true);
            return data;
        }
        if (response.status != 200) throw new IllegalStateException(message(body, "Family Command Center didn't answer. Check the address and that the server is running."));
        describe(data, body);
        return data;
    }

    static JSObject connect(Context context, String rawBase, String profileId, String secret) throws Exception {
        URI base = checkedBase(rawBase);
        if (profileId.trim().isEmpty() || secret.isEmpty()) throw new IllegalArgumentException("Enter the FCC profile and its password.");
        JSONObject payload = new JSONObject();
        payload.put("profileId", profileId.trim());
        payload.put("secret", secret);
        payload.put("device", "mobile");
        Response response = request(base, "POST", "/api/auth/login", payload.toString(), null);
        if (response.status == 403) throw new IllegalArgumentException(message(response.body, "This phone isn't admitted to that household. Accept an invitation in Family Command Center first."));
        if (response.status == 401) throw new IllegalArgumentException("That profile or password didn't match.");
        if (response.status == 429) throw new IllegalArgumentException("Too many attempts. Wait a minute, then try again.");
        if (response.status != 200) throw new IllegalArgumentException(message(response.body, "Family Command Center couldn't sign this phone in."));
        String token = response.body.optString("token", "");
        if (token.isEmpty()) throw new IllegalArgumentException("Family Command Center didn't return a session. Update FCC and try again.");
        try {
            SecureTokenStore.save(context, SecureTokenStore.SLOT_FCC_SESSION, token);
        } catch (Exception e) {
            throw new IllegalStateException("This phone couldn't protect the Family Command Center sign-in. Your recipes are safe. Try again.");
        }
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        prefs.edit().putString(KEY_BASE, base.toString()).remove(LEGACY_KEY_TOKEN).apply();
        return status(context);
    }

    static JSObject signOut(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String base = prefs.getString(KEY_BASE, "");
        String token = sessionToken(context);
        prefs.edit().remove(LEGACY_KEY_TOKEN).apply();
        SecureTokenStore.clear(context, SecureTokenStore.SLOT_FCC_SESSION);
        if (!base.isEmpty() && !token.isEmpty()) {
            try { request(URI.create(base), "POST", "/api/auth/logout", "{}", token); } catch (Exception ignored) { /* The local session is gone either way. */ }
        }
        JSObject data = new JSObject();
        data.put("configured", !base.isEmpty()); data.put("connected", false); data.put("baseUrl", base);
        return data;
    }

    static JSObject upload(Context context, String recipeJson) throws Exception {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String base = prefs.getString(KEY_BASE, "");
        String token = sessionToken(context);
        if (base.isEmpty() || token.isEmpty()) throw new IllegalStateException("Sign in to Family Command Center first.");
        if (recipeJson == null || recipeJson.isEmpty() || recipeJson.length() > 2_000_000) throw new IllegalArgumentException("That recipe is too large for Family Command Center.");
        Response response = request(URI.create(base), "POST", "/api/recipes", recipeJson, token);
        JSObject data = new JSObject();
        data.put("status", response.status);
        if (response.status == 201) {
            JSONObject recipe = response.body.optJSONObject("recipe");
            data.put("ok", true); data.put("id", recipe == null ? "" : recipe.optString("id", ""));
            return data;
        }
        data.put("ok", false);
        data.put("code", response.body.optString("code", ""));
        data.put("message", message(response.body, response.status == 409 ? "Family Command Center already has a recipe with this name or source." : "Family Command Center didn't accept this recipe."));
        return data;
    }

    /** Only http(s), no credentials in the address, and plain http only on a home network. */
    static URI checkedBase(String value) {
        String trimmed = value == null ? "" : value.trim();
        if (trimmed.isEmpty()) throw new IllegalArgumentException("Enter your household server address, such as http://192.168.1.20:8123.");
        URI uri;
        try { uri = new URI(trimmed); } catch (Exception e) { throw new IllegalArgumentException("That address isn't valid. Use the address from Settings → Devices in Family Command Center."); }
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase();
        String host = uri.getHost();
        if (!scheme.equals("http") && !scheme.equals("https")) throw new IllegalArgumentException("The server address must start with http:// or https://.");
        if (host == null || host.isEmpty() || uri.getRawUserInfo() != null) throw new IllegalArgumentException("That address isn't valid. Use the address from Settings → Devices in Family Command Center.");
        if (scheme.equals("http") && !homeNetworkHost(host)) throw new IllegalArgumentException("Use the https:// address for a server that isn't on your home network.");
        String path = uri.getRawPath() == null ? "" : uri.getRawPath();
        while (path.endsWith("/")) path = path.substring(0, path.length() - 1);
        return URI.create(scheme + "://" + host + (uri.getPort() > 0 ? ":" + uri.getPort() : "") + path);
    }

    private static boolean homeNetworkHost(String host) {
        String value = host.toLowerCase();
        if (value.equals("localhost") || value.endsWith(".local") || value.endsWith(".lan") || value.equals("::1") || value.equals("[::1]")) return true;
        if (value.startsWith("127.") || value.startsWith("10.") || value.startsWith("192.168.") || value.startsWith("169.254.")) return true;
        if (value.startsWith("172.")) {
            String[] parts = value.split("\\.");
            if (parts.length == 4) {
                try { int second = Integer.parseInt(parts[1]); return second >= 16 && second <= 31; } catch (NumberFormatException ignored) { return false; }
            }
        }
        return false;
    }

    private static void describe(JSObject data, JSONObject body) {
        JSONObject me = body.optJSONObject("me");
        JSONObject household = body.optJSONObject("household");
        JSONObject permissions = body.optJSONObject("permissions");
        data.put("connected", true);
        data.put("profileName", me == null ? "" : me.optString("displayName", ""));
        data.put("householdName", household == null ? "" : household.optString("name", ""));
        data.put("canEdit", permissions != null && permissions.optBoolean("edit_recipes", false));
    }

    private static String message(JSONObject body, String fallback) {
        if (body == null) return fallback;
        String value = body.optString("message", "");
        if (!value.isEmpty()) return value;
        String error = body.optString("error", "");
        return error.isEmpty() ? fallback : error;
    }

    private static final class Response {
        final int status;
        final JSONObject body;
        Response(int status, JSONObject body) { this.status = status; this.body = body; }
    }

    private static Response request(URI base, String method, String path, String body, String token) throws Exception {
        HttpURLConnection connection = (HttpURLConnection) base.resolve(path).toURL().openConnection();
        try {
            connection.setRequestMethod(method);
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(12000);
            connection.setReadTimeout(20000);
            connection.setRequestProperty("Accept", "application/json");
            connection.setRequestProperty("Origin", base.getScheme() + "://" + base.getRawAuthority());
            if (body != null) {
                connection.setDoOutput(true);
                connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            }
            if (token != null && !token.isEmpty()) connection.setRequestProperty("Cookie", "fcc_session=" + token);
            if (body != null) {
                try (OutputStream output = connection.getOutputStream()) { output.write(body.getBytes(StandardCharsets.UTF_8)); }
            }
            int status = connection.getResponseCode();
            InputStream stream = status >= 400 ? connection.getErrorStream() : connection.getInputStream();
            String text = stream == null ? "" : read(stream);
            return new Response(status, text.isEmpty() ? new JSONObject() : new JSONObject(text));
        } catch (IllegalArgumentException e) {
            throw e;
        } catch (Exception e) {
            throw new IllegalStateException("Family Command Center couldn't be reached. Check the address and that this phone is on the same network.");
        } finally {
            connection.disconnect();
        }
    }

    private static String read(InputStream stream) throws Exception {
        try (InputStream input = stream; ByteArrayOutputStream buffer = new ByteArrayOutputStream()) {
            byte[] chunk = new byte[8192];
            int count;
            while ((count = input.read(chunk)) != -1) {
                if (buffer.size() + count > LIMIT) throw new IllegalStateException("Family Command Center sent an unexpectedly large answer.");
                buffer.write(chunk, 0, count);
            }
            return buffer.toString(StandardCharsets.UTF_8.name());
        }
    }
}
