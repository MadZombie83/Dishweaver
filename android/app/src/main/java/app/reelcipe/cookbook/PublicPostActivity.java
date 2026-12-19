package app.reelcipe.cookbook;

import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Rect;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.PixelCopy;
import android.view.View;
import android.webkit.PermissionRequest;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.ImageButton;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;
import org.json.JSONTokener;
import org.json.JSONObject;
import org.json.JSONArray;
import java.io.InputStream;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.function.Consumer;
import java.util.ArrayList;

public class PublicPostActivity extends AppCompatActivity {
    private WebView web;
    private Button captionButton, imageButton;
    private TextView status;
    private String source, postId, postScript, caption = "", slideText = "";
    private boolean reading, available, loadFailed, automatic, autoStarted;
    private int captionAttempts;
    private int lastSlide, totalSlides;
    private boolean slidesComplete = true;
    private final JSONArray slides = new JSONArray();
    private long pageDeadline;
    private TextRecognizer recognizer;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable timeout = () -> { if (!isDestroyed()) status.setText("Recognition is taking longer than expected. You can close this post and try a saved image."); };
    private final Runnable autoTimeout = () -> { if (!isDestroyed() && !isFinishing()) { slidesComplete = false; done(caption, "caption", slideText); } };

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        String player;
        try {
            source = getIntent().getStringExtra("sourceUrl"); postId = TikTokPosts.id(source); player = TikTokPosts.player(source);
            automatic = getIntent().getBooleanExtra("automatic", false);
            caption = getIntent().getStringExtra("caption"); if (caption == null) caption = "";
            try (InputStream input = getAssets().open("recipe-post.js"); ByteArrayOutputStream output = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[4096]; int count;
                while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
                postScript = output.toString(StandardCharsets.UTF_8.name());
            }
        } catch (Exception e) { setResult(RESULT_CANCELED); finish(); return; }
        LinearLayout root = new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL); root.setBackgroundColor(Color.WHITE);
        ViewCompat.setOnApplyWindowInsetsListener(root, (view, insets) -> {
            Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom); return insets;
        });
        LinearLayout header = new LinearLayout(this); header.setGravity(android.view.Gravity.CENTER_VERTICAL);
        ImageButton close = new ImageButton(this); close.setImageResource(android.R.drawable.ic_menu_close_clear_cancel); close.setBackgroundColor(Color.TRANSPARENT); close.setContentDescription("Close post");
        close.setOnClickListener(view -> finish()); header.addView(close, new LinearLayout.LayoutParams(dp(52), dp(52)));
        TextView title = new TextView(this); title.setText("Recipe post"); title.setTextColor(Color.BLACK); title.setTextSize(18); header.addView(title);
        root.addView(header);
        status = new TextView(this); status.setText("Loading post..."); status.setTextSize(14); status.setPadding(dp(16), dp(4), dp(16), dp(8)); status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE); root.addView(status);
        web = new WebView(this);
        web.setOnTouchListener((view, event) -> automatic && reading);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        WebSettings settings = web.getSettings(); settings.setJavaScriptEnabled(true); settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false); settings.setAllowContentAccess(false); settings.setGeolocationEnabled(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false); settings.setSupportMultipleWindows(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW); settings.setMediaPlaybackRequiresUserGesture(true);
        if (Build.VERSION.SDK_INT >= 26) settings.setSafeBrowsingEnabled(true);
        web.setWebChromeClient(new WebChromeClient() { @Override public void onPermissionRequest(PermissionRequest request) { request.deny(); } });
        web.setWebViewClient(new WebViewClient() {
            @Override public void onPageStarted(WebView view, String url, Bitmap favicon) {
                available = false; loadFailed = false; status.setText("Loading post..."); buttons();
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return request.isForMainFrame() && !TikTokPosts.isPlayer(request.getUrl().toString(), postId);
            }
            @Override public void onPageFinished(WebView view, String url) {
                if (!loadFailed && TikTokPosts.isPlayer(url, postId)) {
                    available = true; status.setText("Ready"); buttons();
                    if (automatic && !autoStarted) {
                        autoStarted = true; reading = true; buttons();
                        // Readiness, not navigation, starts the caption/slide budget: a slow load
                        // must not eat the fifteen seconds the reader gets to find the caption.
                        pageDeadline = android.os.SystemClock.elapsedRealtime() + 15000;
                        handler.removeCallbacks(autoTimeout);
                        handler.postDelayed(autoTimeout, source.contains("/photo/") ? 120000 : 30000);
                        inspectPost();
                    }
                }
            }
            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) unavailable();
            }
            @Override public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
                if (request.isForMainFrame()) unavailable();
            }
        });
        root.addView(web, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1));
        LinearLayout actions = new LinearLayout(this); actions.setPadding(dp(8), dp(4), dp(8), dp(8));
        captionButton = command(source.contains("/photo/") ? "Read all slides" : "Read caption", android.R.drawable.ic_menu_edit, view -> readCaption());
        imageButton = command("Read slide", android.R.drawable.ic_menu_gallery, view -> captureImage());
        actions.addView(captionButton, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1));
        actions.addView(imageButton, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1));
        actions.setVisibility(automatic ? View.GONE : View.VISIBLE); root.addView(actions);
        setContentView(root); buttons();
        // The load guard stays here; onPageFinished restarts both timers from readiness.
        if (automatic) { reading = true; handler.postDelayed(autoTimeout, source.contains("/photo/") ? 120000 : 30000); }
        web.loadUrl(player);
    }
    private int dp(int value) { return Math.round(value * getResources().getDisplayMetrics().density); }
    private Button command(String text, int icon, View.OnClickListener action) {
        Button button = new Button(this); button.setText(text); button.setAllCaps(false); button.setTextSize(14); button.setMinHeight(dp(48));
        button.setCompoundDrawablesWithIntrinsicBounds(icon, 0, 0, 0); button.setCompoundDrawablePadding(dp(6)); button.setOnClickListener(action); return button;
    }
    private void buttons() { if (captionButton != null) { captionButton.setEnabled(available && !reading); imageButton.setEnabled(available && !reading); } }
    private void unavailable() {
        loadFailed = true; available = false; status.setText("Post unavailable. Try a saved recipe image."); buttons();
        if (automatic) done(caption, "caption", "");
    }
    private boolean safePage() { return web != null && TikTokPosts.isPlayer(web.getUrl(), postId); }
    private void readCaption() {
        if (!safePage() || reading) return;
        reading = true; buttons(); pageDeadline = android.os.SystemClock.elapsedRealtime() + 15000;
        handler.postDelayed(autoTimeout, source.contains("/photo/") ? 120000 : 30000);
        inspectPost();
    }
    private void inspectPost() {
        if (isDestroyed() || isFinishing()) return;
        if (!safePage()) { done("", "caption", ""); return; }
        status.setText("Reading recipe...");
        web.evaluateJavascript(postScript.replace("__REELCIPE_MODE__", source.contains("/photo/") ? "prepare" : "snapshot"), value -> {
            if (isDestroyed() || isFinishing() || !safePage()) return;
            try {
                Object decoded = new JSONTokener(value).nextValue();
                JSONObject state = new JSONObject((String) decoded);
                // The player can answer with TikTok's "Watch now" app card instead of the post.
                // It holds no caption and no slide, so stop rather than wait out the read budget.
                if (state.optBoolean("blocked")) { done(caption, "caption", ""); return; }
                JSONObject image = state.optJSONObject("image");
                boolean photo = source.contains("/photo/");
                totalSlides = Math.max(totalSlides, Math.min(35, state.optInt("count")));
                int index = image == null ? 0 : image.optInt("index");
                boolean waiting = (!state.optBoolean("caption") && caption.isEmpty()) || (photo && (image == null || !image.optBoolean("ready") || index != lastSlide + 1));
                if (waiting && android.os.SystemClock.elapsedRealtime() < pageDeadline) {
                    if (photo && lastSlide == 0 && index > 1 && image.optBoolean("ready")) {
                        web.evaluateJavascript(postScript.replace("__REELCIPE_MODE__", "previous").replace("__REELCIPE_INDEX__", Integer.toString(index - 2)), ignored -> handler.postDelayed(this::inspectPost, 400)); return;
                    }
                    handler.postDelayed(this::inspectPost, 400); return;
                }
                if (photo && waiting) { slidesComplete = false; requestCaption(); return; }
                if (photo && image != null && lastSlide < 20) {
                    status.setText("Reading slide " + index + " of " + totalSlides + "...");
                    double x = web.getWidth() / Math.max(1.0, state.optDouble("width", 1));
                    double y = web.getHeight() / Math.max(1.0, state.optDouble("height", 1));
                    Rect crop = new Rect((int) Math.floor(image.getDouble("left") * x), (int) Math.floor(image.getDouble("top") * y), (int) Math.ceil(image.getDouble("right") * x), (int) Math.ceil(image.getDouble("bottom") * y));
                    boolean next = state.optBoolean("next");
                    // Capture only a fully settled slide, with player controls outside the OCR text.
                    web.postVisualStateCallback(0, new WebView.VisualStateCallback() {
                        @Override public void onComplete(long requestId) {
                            if (!isDestroyed() && !isFinishing()) web.post(() -> capture(crop, true, text -> {
                                lastSlide = index;
                                if (index == 1) slideText = text.substring(0, Math.min(4000, text.length()));
                                try { JSONObject slide = new JSONObject(); slide.put("index", index); slide.put("text", text.substring(0, Math.min(12000, text.length()))); slides.put(slide); }
                                catch (Exception ignored) { slidesComplete = false; }
                                if (next && lastSlide < 20) {
                                    pageDeadline = android.os.SystemClock.elapsedRealtime() + 6000;
                                    web.evaluateJavascript(postScript.replace("__REELCIPE_MODE__", "next").replace("__REELCIPE_INDEX__", Integer.toString(lastSlide)), result -> {
                                        if ("true".equals(result)) handler.postDelayed(PublicPostActivity.this::inspectPost, 400);
                                        else { slidesComplete = false; requestCaption(); }
                                    });
                                } else { if (next || lastSlide < totalSlides) slidesComplete = false; requestCaption(); }
                            }));
                        }
                    }); return;
                }
            } catch (Exception ignored) { slidesComplete = false; }
            requestCaption();
        });
    }
    private void requestCaption() {
        if (isDestroyed() || isFinishing()) return;
        if (!safePage()) { done("", "caption", slideText); return; }
        status.setText("Reading caption...");
        // Expand only the selected post's public description, never account state or login controls.
        web.evaluateJavascript(postScript.replace("__REELCIPE_MODE__", "caption"), value -> {
            if (isDestroyed() || isFinishing()) return;
            boolean found = false;
            try {
                Object decoded = new JSONTokener(value).nextValue();
                if (safePage() && decoded instanceof String && !((String) decoded).trim().isEmpty()) { caption = ((String) decoded).trim(); found = true; }
            } catch (Exception ignored) {}
            if (!found && ++captionAttempts < 10 && safePage()) { handler.postDelayed(this::requestCaption, 300); return; }
            done(caption, "caption", slideText);
        });
    }
    private void captureImage() {
        if (!safePage() || reading) return;
        reading = true; buttons(); status.setText("Reading slide...");
        capture(new Rect(0, 0, web.getWidth(), web.getHeight()), false, text -> {
            if (!text.trim().isEmpty()) done(text, "image", "");
            else { reading = false; status.setText("No readable recipe text found. Try a clearer slide or saved image."); buttons(); }
        });
    }
    private void capture(Rect crop, boolean titleSlide, Consumer<String> callback) {
        if (isDestroyed() || isFinishing()) return;
        if (!safePage() || !crop.intersect(0, 0, web.getWidth(), web.getHeight())) { callback.accept(""); return; }
        try {
            double scale = Math.min(1, 2048.0 / Math.max(crop.width(), crop.height()));
            Bitmap bitmap = Bitmap.createBitmap(Math.max(1, (int) (crop.width() * scale)), Math.max(1, (int) (crop.height() * scale)), Bitmap.Config.ARGB_8888);
            if (Build.VERSION.SDK_INT >= 26) {
                int[] origin = new int[2]; web.getLocationInWindow(origin);
                Rect area = new Rect(crop); area.offset(origin[0], origin[1]);
                try {
                    PixelCopy.request(getWindow(), area, bitmap, result -> {
                        if (result == PixelCopy.SUCCESS && !isDestroyed() && !isFinishing()) recognize(bitmap, titleSlide, callback);
                        else { bitmap.recycle(); if (!isDestroyed() && !isFinishing()) { if (titleSlide) slidesComplete = false; callback.accept(""); } }
                    }, handler);
                } catch (RuntimeException e) { bitmap.recycle(); throw e; }
            } else {
                try { Canvas canvas = new Canvas(bitmap); canvas.scale((float) scale, (float) scale); canvas.translate(-crop.left, -crop.top); web.draw(canvas); recognize(bitmap, titleSlide, callback); }
                catch (RuntimeException | Error e) { bitmap.recycle(); throw e; }
            }
        } catch (Exception | OutOfMemoryError e) { if (titleSlide) slidesComplete = false; callback.accept(""); }
    }
    private void recognize(Bitmap bitmap, boolean titleSlide, Consumer<String> callback) {
        try {
            if (recognizer == null) recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
            handler.postDelayed(timeout, 30000);
            recognizer.process(InputImage.fromBitmap(bitmap, 0)).addOnCompleteListener(task -> {
                bitmap.recycle(); handler.removeCallbacks(timeout);
                if (isDestroyed() || isFinishing()) return;
                if (!task.isSuccessful()) { if (titleSlide) slidesComplete = false; callback.accept(""); return; }
                if (!titleSlide) { callback.accept(task.getResult().getText()); return; }
                callback.accept(RecipeSlideReader.read(task.getResult()));
            });
        } catch (RuntimeException | OutOfMemoryError e) { bitmap.recycle(); handler.removeCallbacks(timeout); if (titleSlide) slidesComplete = false; callback.accept(""); }
    }
    private void done(String text, String method, String slide) {
        if (isDestroyed() || isFinishing()) return;
        handler.removeCallbacks(autoTimeout);
        Intent result = new Intent(); result.putExtra("text", text.substring(0, Math.min(24000, text.length()))); result.putExtra("slideText", slide); result.putExtra("method", method); result.putExtra("sourceUrl", source);
        result.putExtra("slidesJson", slides.toString()); result.putExtra("totalSlides", totalSlides); result.putExtra("slidesComplete", slidesComplete && lastSlide == totalSlides && totalSlides > 0);
        setResult(RESULT_OK, result); finish();
    }
    @Override protected void onPause() { if (web != null) web.onPause(); super.onPause(); }
    @Override protected void onResume() { super.onResume(); if (web != null) web.onResume(); }
    @Override protected void onDestroy() {
        handler.removeCallbacksAndMessages(null); if (recognizer != null) recognizer.close();
        if (web != null) { web.stopLoading(); web.destroy(); } super.onDestroy();
    }
}
