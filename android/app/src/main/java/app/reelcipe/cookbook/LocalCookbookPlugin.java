package app.reelcipe.cookbook;

import android.Manifest;
import android.app.Activity;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Rect;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.view.WindowManager;
import android.webkit.WebSettings;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.google.android.gms.tasks.Tasks;
import com.google.android.gms.tasks.Task;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.zip.GZIPInputStream;

@CapacitorPlugin(name = "LocalCookbook", permissions = {
    @Permission(alias = "audio", strings = { Manifest.permission.RECORD_AUDIO }),
    @Permission(alias = "camera", strings = { Manifest.permission.CAMERA })
})
public class LocalCookbookPlugin extends Plugin {
    private CookbookDatabase database;
    private QwenRecipeAi qwen;
    private final OnDeviceRecipeAi recipeAi = new OnDeviceRecipeAi();
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final AtomicBoolean scanning = new AtomicBoolean(false);
    private volatile boolean transcribing;
    private String sharedText = "";
    private String userAgent;
    private String pendingPhotoPath;
    @Override public void load() {
        database = new CookbookDatabase(getContext());
        qwen = new QwenRecipeAi(getContext());
        userAgent = WebSettings.getDefaultUserAgent(getContext());
        SourceAudio.cleanStale(getContext());
        receive(getActivity().getIntent());
    }
    private synchronized void receive(Intent intent) {
        if (intent != null && Intent.ACTION_SEND.equals(intent.getAction()) && "text/plain".equals(intent.getType())) {
            String text = intent.getStringExtra(Intent.EXTRA_TEXT);
            if (text != null) sharedText = text.substring(0, Math.min(26000, text.length()));
        }
    }
    @Override protected void handleOnNewIntent(Intent intent) {
        receive(intent); notifyListeners("sharedRecipe", new JSObject());
    }
    @PluginMethod public synchronized void readSharedText(PluginCall call) {
        JSObject data = new JSObject(); data.put("text", sharedText); sharedText = "";
        Intent launch = getActivity().getIntent(); if (launch != null) launch.removeExtra(Intent.EXTRA_TEXT);
        call.resolve(data);
    }
    @PluginMethod public void list(PluginCall call) {
        worker.execute(() -> { try { CookbookDatabase.Library library = database.list(); JSObject data = new JSObject(); data.put("recipes", new JSArray(library.recipes.toString())); data.put("skipped", library.skipped); call.resolve(data); } catch (Exception e) { call.reject("Your cookbook couldn't be opened. Your saved data has not been removed."); } });
    }
    @PluginMethod public void save(PluginCall call) {
        JSObject recipe = call.getObject("recipe");
        if (recipe == null) { call.reject("A recipe is required."); return; }
        worker.execute(() -> { try { JSObject data = new JSObject(); org.json.JSONObject saved = database.save(recipe, call.getBoolean("trackSync", false), call.getBoolean("guardPending", false)); data.put("recipe", saved); data.put("skipped", saved == null); call.resolve(data); } catch (Exception e) { call.reject("The recipe couldn't be saved. Check the recipe fields and available device storage."); } });
    }
    @PluginMethod public void remove(PluginCall call) {
        String id = call.getString("id", "");
        if (!id.matches("[0-9a-fA-F-]{36}")) { call.reject("Invalid recipe ID."); return; }
        worker.execute(() -> { try { boolean applied = database.remove(id, call.getBoolean("trackSync", false), call.getBoolean("guardPending", false)); JSObject data = new JSObject(); data.put("skipped", !applied); call.resolve(data); } catch (Exception e) { call.reject("The recipe couldn't be deleted."); } });
    }
    @PluginMethod public void readSyncChanges(PluginCall call) {
        worker.execute(() -> { try { JSObject data = new JSObject(); data.put("changes", new JSArray(database.changes(call.getArray("ids")).toString())); call.resolve(data); } catch (Exception e) { call.reject("The sync journal could not be read. Your changes are still on this phone."); } });
    }
    @PluginMethod public void trackSyncChanges(PluginCall call) {
        JSArray ids = call.getArray("ids", new JSArray());
        worker.execute(() -> { try { database.trackChanges(ids); call.resolve(); } catch (Exception e) { call.reject("The sync journal could not be saved."); } });
    }
    @PluginMethod public void acknowledgeSyncChanges(PluginCall call) {
        JSArray receipts = call.getArray("receipts", new JSArray());
        worker.execute(() -> { try { database.acknowledgeChanges(receipts); call.resolve(); } catch (Exception e) { call.reject("The sync acknowledgement could not be saved. Sync will retry safely."); } });
    }
    @PluginMethod public void removeUnreadable(PluginCall call) {
        JSArray list = call.getArray("ids");
        java.util.List<String> ids = new java.util.ArrayList<>();
        if (list != null) for (int i = 0; i < list.length(); i++) ids.add(list.optString(i, ""));
        worker.execute(() -> { try { JSObject data = new JSObject(); data.put("count", database.removeUnreadable(ids)); call.resolve(data); } catch (Exception e) { call.reject("The damaged recipes couldn't be deleted."); } });
    }
    @PluginMethod public void restore(PluginCall call) {
        JSArray recipes = call.getArray("recipes");
        if (recipes == null) { call.reject("A backup is required."); return; }
        worker.execute(() -> { try { JSObject data = new JSObject(); data.put("count", database.restore(recipes, call.getBoolean("trackSync", false))); call.resolve(data); } catch (Exception e) { call.reject("This backup couldn't be restored. Existing recipes were not changed."); } });
    }
    @PluginMethod public void exportBackup(PluginCall call) {
        String content = call.getString("content", "");
        if (content.isEmpty() || content.length() > 20000000) { call.reject("The backup is too large."); return; }
        File staged;
        try { staged = BackupExportFile.stage(getContext().getCacheDir(), content); }
        catch (Exception e) { call.reject("The backup couldn't be prepared. Your cookbook has not changed."); return; }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT); intent.addCategory(Intent.CATEGORY_OPENABLE); intent.setType("application/json");
        intent.putExtra(Intent.EXTRA_TITLE, call.getString("name", "dishweaver-backup.json").replaceAll("[^A-Za-z0-9._-]", "-"));
        // Capacitor saves a pending plugin call while the file picker is open. Keep the
        // cookbook JSON out of that saved state so Android does not hit TransactionTooLargeException.
        call.getData().remove("content");
        call.getData().put("stagedBackup", staged.getName());
        startActivityForResult(call, intent, "backupResult");
    }
    @ActivityCallback private void backupResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        File staged = BackupExportFile.resolve(getContext().getCacheDir(), call.getString("stagedBackup", ""));
        Uri uri = result.getData() == null ? null : result.getData().getData();
        if (result.getResultCode() != Activity.RESULT_OK || uri == null) {
            if (staged != null) staged.delete();
            JSObject data = new JSObject(); data.put("cancelled", true); call.resolve(data); return;
        }
        worker.execute(() -> {
            try {
                if (staged == null || !staged.isFile()) throw new IllegalStateException("Backup staging missing");
                try (OutputStream output = getContext().getContentResolver().openOutputStream(uri, "wt")) {
                    if (output == null) throw new IllegalStateException("Unavailable destination");
                    BackupExportFile.copy(staged, output);
                }
                call.resolve();
            } catch (Exception e) { call.reject("The backup couldn't be written. Your cookbook has not changed."); }
            finally { if (staged != null) staged.delete(); }
        });
    }
    /** Sign-in state for the household's own Family Command Center server. */
    @PluginMethod public void fccStatus(PluginCall call) {
        worker.execute(() -> { try { call.resolve(FamilyCommandCenter.status(getContext())); } catch (Exception e) { call.reject(fccMessage(e)); } });
    }
    @PluginMethod public void fccConnect(PluginCall call) {
        String baseUrl = call.getString("baseUrl", ""), profileId = call.getString("profileId", ""), secret = call.getString("secret", "");
        worker.execute(() -> { try { call.resolve(FamilyCommandCenter.connect(getContext(), baseUrl, profileId, secret)); } catch (Exception e) { call.reject(fccMessage(e)); } });
    }
    @PluginMethod public void fccSignOut(PluginCall call) {
        worker.execute(() -> call.resolve(FamilyCommandCenter.signOut(getContext())));
    }
    @PluginMethod public void fccUpload(PluginCall call) {
        String recipe = call.getString("recipe", "");
        worker.execute(() -> { try { call.resolve(FamilyCommandCenter.upload(getContext(), recipe)); } catch (Exception e) { call.reject(fccMessage(e)); } });
    }
    private static String fccMessage(Exception e) {
        String message = e.getMessage();
        return message == null || message.isEmpty() ? "Family Command Center couldn't be reached." : message;
    }
    /** Keystore-backed bearer token for automatic Family Command Center sync. */
    @PluginMethod public void getSyncToken(PluginCall call) {
        worker.execute(() -> {
            JSObject data = new JSObject();
            try {
                String token = SecureTokenStore.load(getContext(), SecureTokenStore.SLOT_FCC_SYNC);
                if (token == null || token.isEmpty()) data.put("status", "missing");
                else { data.put("status", "ok"); data.put("token", token); }
            } catch (Exception e) { data.put("status", "error"); }
            call.resolve(data);
        });
    }
    @PluginMethod public void setSyncToken(PluginCall call) {
        String token = call.getString("token", "");
        if (token == null || token.length() < 20 || token.length() > 200 || token.chars().anyMatch(Character::isWhitespace)) {
            call.reject("The Family Command Center pairing token is invalid.", "TOKEN_INVALID");
            return;
        }
        worker.execute(() -> {
            try {
                SecureTokenStore.save(getContext(), SecureTokenStore.SLOT_FCC_SYNC, token);
                JSObject data = new JSObject(); data.put("stored", true); call.resolve(data);
            } catch (Exception e) {
                call.reject("Dishweaver couldn't protect the Family Command Center pairing on this phone. Your recipes are safe. Try again.", "TOKEN_STORE_FAILED");
            }
        });
    }
    @PluginMethod public void clearSyncToken(PluginCall call) {
        worker.execute(() -> {
            SecureTokenStore.clear(getContext(), SecureTokenStore.SLOT_FCC_SYNC);
            JSObject data = new JSObject(); data.put("cleared", true); call.resolve(data);
        });
    }
    @PluginMethod public void fetchSource(PluginCall call) {
        String url = call.getString("url", "");
        worker.execute(() -> {
            try {
                URI uri = SourceUrls.checked(url); long deadline = System.currentTimeMillis() + 20000;
                for (int redirects = 0; redirects <= 4; redirects++) {
                    int remaining = (int) (deadline - System.currentTimeMillis()); if (remaining <= 0) throw new IllegalStateException("Timed out");
                    HttpURLConnection connection = PublicPages.open(uri);
                    connection.setInstanceFollowRedirects(false); connection.setConnectTimeout(Math.min(remaining, 8000)); connection.setReadTimeout(Math.min(remaining, 8000));
                    connection.setRequestProperty("User-Agent", SourceUrls.fetchAgent(uri, userAgent)); connection.setRequestProperty("Accept", "text/html");
                    try {
                        int status = connection.getResponseCode();
                        if (status >= 300 && status < 400) {
                            String location = connection.getHeaderField("Location"); if (location == null) throw new IllegalStateException("Missing redirect");
                            uri = SourceUrls.checked(uri.resolve(location).toString()); continue;
                        }
                        if (status < 200 || status >= 300 || connection.getContentLengthLong() > 2000000) throw new IllegalStateException("Unavailable public page");
                        InputStream raw = connection.getInputStream();
                        try (InputStream input = "gzip".equalsIgnoreCase(connection.getContentEncoding()) ? new GZIPInputStream(raw) : raw; ByteArrayOutputStream buffer = new ByteArrayOutputStream()) {
                            byte[] chunk = new byte[8192]; int count;
                            while ((count = input.read(chunk)) != -1) {
                                if (buffer.size() + count > 2000000 || System.currentTimeMillis() > deadline) throw new IllegalStateException("Page limit reached");
                                buffer.write(chunk, 0, count);
                            }
                            JSObject data = new JSObject(); data.put("html", buffer.toString(StandardCharsets.UTF_8.name())); data.put("finalUrl", uri.toString()); call.resolve(data); return;
                        }
                    } finally { connection.disconnect(); }
                }
                throw new IllegalStateException("Too many redirects");
            } catch (Exception e) { call.reject("This platform didn't provide accessible public recipe text."); }
        });
    }
    @PluginMethod public void readPublicPost(PluginCall call) {
        if (!scanning.compareAndSet(false, true)) { call.reject("An image or post is already being read."); return; }
        try {
            String source = call.getString("sourceUrl", ""); TikTokPosts.id(source);
            Intent intent = new Intent(getContext(), PublicPostActivity.class); intent.putExtra("sourceUrl", source);
            intent.putExtra("automatic", call.getBoolean("automatic", false));
            String caption = call.getString("caption", ""); intent.putExtra("caption", caption.substring(0, Math.min(20000, caption.length())));
            startActivityForResult(call, intent, "postResult");
        } catch (Exception e) { scanning.set(false); call.reject("Open a resolved TikTok post, or choose a saved recipe image."); }
    }
    @ActivityCallback private void postResult(PluginCall call, ActivityResult result) {
        scanning.set(false); if (call == null) return;
        Intent returned = result.getData(); JSObject data = new JSObject();
        if (result.getResultCode() != Activity.RESULT_OK || returned == null) { data.put("cancelled", true); call.resolve(data); return; }
        String text = returned.getStringExtra("text"), method = returned.getStringExtra("method");
        if (text == null || (!"image".equals(method) && !"caption".equals(method))) { call.reject("The post couldn't be read. Try a saved recipe image."); return; }
        String slide = returned.getStringExtra("slideText");
        data.put("text", text.substring(0, Math.min(24000, text.length()))); data.put("slideText", slide == null ? "" : slide.substring(0, Math.min(4000, slide.length())));
        try { data.put("slides", new com.getcapacitor.JSArray(returned.getStringExtra("slidesJson"))); }
        catch (Exception ignored) { data.put("slides", new com.getcapacitor.JSArray()); }
        data.put("totalSlides", returned.getIntExtra("totalSlides", 0)); data.put("slidesComplete", returned.getBooleanExtra("slidesComplete", false));
        data.put("method", method); data.put("sourceUrl", call.getString("sourceUrl", "")); call.resolve(data);
    }
    /** Reads a TikTok photo post's public slides with on-device OCR, without opening the player. */
    @PluginMethod public void readPostImages(PluginCall call) {
        if (!scanning.compareAndSet(false, true)) { call.reject("An image or post is already being read."); return; }
        JSArray input = call.getArray("urls");
        List<String> urls = new ArrayList<>();
        try {
            if (input != null) for (int index = 0; index < input.length() && index < PostImages.MAX_IMAGES; index++) {
                Object value = input.opt(index);
                PostImages.checked(value);
                urls.add((String) value);
            }
            if (urls.isEmpty()) throw new IllegalArgumentException("No slides");
        } catch (Exception e) {
            scanning.set(false);
            call.reject("These post images couldn't be read. Choose a saved recipe image instead.");
            return;
        }
        worker.execute(() -> {
            TextRecognizer recognizer = null;
            JSArray slides = new JSArray();
            boolean complete = true;
            try {
                recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
                long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(120);
                for (int index = 0; index < urls.size(); index++) {
                    long remaining = deadline - System.nanoTime();
                    if (remaining <= 0) { complete = false; break; }
                    Bitmap image = null; Task<Text> pending = null; String text = "";
                    try {
                        image = PostImages.download(urls.get(index), userAgent);
                        if (image == null) complete = false;
                        else {
                            pending = recognizer.process(InputImage.fromBitmap(image, 0));
                            Text recognized = Tasks.await(pending, Math.min(remaining, TimeUnit.SECONDS.toNanos(30)), TimeUnit.NANOSECONDS);
                            text = RecipeSlideReader.read(recognized);
                        }
                    } catch (OutOfMemoryError | Exception e) { complete = false; }
                    finally {
                        if (image != null) {
                            Bitmap owned = image;
                            if (pending == null || pending.isComplete()) owned.recycle();
                            else pending.addOnCompleteListener(ignored -> owned.recycle());
                        }
                    }
                    JSObject slide = new JSObject();
                    slide.put("index", index + 1);
                    slide.put("text", text.substring(0, Math.min(12000, text.length())));
                    slides.put(slide);
                }
                JSObject data = new JSObject();
                data.put("slides", slides); data.put("slidesComplete", complete && slides.length() == urls.size());
                call.resolve(data);
            } catch (OutOfMemoryError e) { call.reject("These post images need too much memory. Try a saved recipe image instead."); }
            catch (Exception e) { call.reject("These post images couldn't be read. Choose a saved recipe image instead."); }
            finally { if (recognizer != null) recognizer.close(); scanning.set(false); }
        });
    }
    /**
     * Keeps the post's own cover photo as a small local JPEG. The page's image address expires,
     * so only the downscaled copy is returned; the address is never logged.
     */
    @PluginMethod public void fetchCoverImage(PluginCall call) {
        String url = call.getString("url", "");
        worker.execute(() -> {
            JSObject data = new JSObject();
            try { data.put("cover", CoverImage.download(url, userAgent)); }
            catch (Exception | OutOfMemoryError e) { data.put("cover", ""); }
            call.resolve(data);
        });
    }
    @PluginMethod public void pickCover(PluginCall call) {
        if (!scanning.compareAndSet(false, true)) { call.reject("An image or post is already being read."); return; }
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT); intent.addCategory(Intent.CATEGORY_OPENABLE); intent.setType("image/*");
        try { startActivityForResult(call, intent, "coverResult"); } catch (Exception e) { scanning.set(false); call.reject("An image picker isn't available on this device."); }
    }
    @ActivityCallback private void coverResult(PluginCall call, ActivityResult result) {
        if (call == null) { scanning.set(false); return; }
        Uri uri = result.getData() == null ? null : result.getData().getData();
        if (result.getResultCode() != Activity.RESULT_OK || uri == null) { scanning.set(false); JSObject data = new JSObject(); data.put("cancelled", true); call.resolve(data); return; }
        worker.execute(() -> {
            Bitmap photo = null;
            try {
                photo = ImageTextReader.read(getContext().getContentResolver(), uri);
                JSObject data = new JSObject(); data.put("cover", CoverImage.dataUrl(photo)); call.resolve(data);
            } catch (OutOfMemoryError e) { call.reject("This photo needs too much memory. Try a smaller image."); }
            catch (Exception e) { call.reject("That photo couldn't be read. Choose a JPEG or PNG under 10 MB."); }
            finally { if (photo != null) photo.recycle(); scanning.set(false); }
        });
    }
    /** Shares a recipe the cook chose to share; nothing is sent without this action. */
    @PluginMethod public void shareText(PluginCall call) {
        String text = call.getString("text", "");
        if (text.trim().isEmpty() || text.length() > 60000) { call.reject("There is nothing to share."); return; }
        String title = call.getString("title", "Recipe");
        Intent intent = new Intent(Intent.ACTION_SEND);
        intent.setType("text/plain");
        intent.putExtra(Intent.EXTRA_TEXT, text);
        if (title != null && !title.isEmpty()) intent.putExtra(Intent.EXTRA_SUBJECT, title.substring(0, Math.min(180, title.length())));
        Intent chooser = Intent.createChooser(intent, "Share recipe");
        chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(chooser);
        call.resolve();
    }
    /** Keeps the screen lit only while cook mode is open, then releases it. */
    @PluginMethod public void setAwake(PluginCall call) {
        boolean on = call.getBoolean("on", false);
        Activity activity = getActivity();
        if (activity == null) { call.reject("No screen is open."); return; }
        activity.runOnUiThread(() -> {
            if (on) activity.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else activity.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            JSObject data = new JSObject(); data.put("on", on); call.resolve(data);
        });
    }
    @PluginMethod public void scanVideo(PluginCall call) {
        if (!scanning.compareAndSet(false, true)) { call.reject("An image or video is already being read."); return; }
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT); intent.addCategory(Intent.CATEGORY_OPENABLE); intent.setType("video/*");
        try { startActivityForResult(call, intent, "videoResult"); } catch (Exception e) { scanning.set(false); call.reject("A video picker isn't available on this device."); }
    }
    @PluginMethod public void qwenStatus(PluginCall call) { qwen.check(call); }
    @PluginMethod public void downloadQwen(PluginCall call) { qwen.download(call, data -> notifyListeners("qwenDownload", data)); }
    @PluginMethod public void removeQwen(PluginCall call) { qwen.remove(call); }
    @PluginMethod public void cancelQwen(PluginCall call) { qwen.cancel(); call.resolve(); }
    @PluginMethod public void analyzeQwenRecipe(PluginCall call) { qwen.analyze(call); }
    @PluginMethod public void analyzeQwenSections(PluginCall call) { qwen.sections(call); }
    @PluginMethod public void aiStatus(PluginCall call) { recipeAi.check(call); }
    @PluginMethod public void downloadAi(PluginCall call) { recipeAi.download(call, data -> notifyListeners("aiDownload", data)); }
    @PluginMethod public void analyzeRecipe(PluginCall call) { recipeAi.analyze(call); }
    @PluginMethod public void analyzeSections(PluginCall call) { recipeAi.sections(call); }
    @PluginMethod public void cancelAi(PluginCall call) { recipeAi.cancel(); call.resolve(); }
    private static final int MAX_IMAGES = 6;
    /**
     * Reads one to six chosen screenshots or photos in order. Each keeps its own thumbnail so a
     * batch of separate recipe cards becomes separate drafts; nothing leaves the phone.
     */
    @PluginMethod public void scanImages(PluginCall call) {
        if (!scanning.compareAndSet(false, true)) { call.reject("An image or post is already being read."); return; }
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT); intent.addCategory(Intent.CATEGORY_OPENABLE); intent.setType("image/*");
        intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        try { startActivityForResult(call, intent, "imagesResult"); } catch (Exception e) { scanning.set(false); call.reject("An image picker isn't available on this device."); }
    }
    @ActivityCallback private void imagesResult(PluginCall call, ActivityResult result) {
        if (call == null) { scanning.set(false); return; }
        Intent returned = result.getData();
        List<Uri> uris = new ArrayList<>();
        if (result.getResultCode() == Activity.RESULT_OK && returned != null) {
            ClipData clip = returned.getClipData();
            if (clip != null) for (int index = 0; index < clip.getItemCount() && uris.size() < MAX_IMAGES; index++) uris.add(clip.getItemAt(index).getUri());
            if (uris.isEmpty() && returned.getData() != null) uris.add(returned.getData());
        }
        if (uris.isEmpty()) { scanning.set(false); JSObject data = new JSObject(); data.put("cancelled", true); call.resolve(data); return; }
        worker.execute(() -> {
            TextRecognizer recognizer = null;
            JSArray texts = new JSArray(); JSArray covers = new JSArray();
            boolean anyRead = false, memory = false;
            try {
                recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
                long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(120);
                for (Uri uri : uris) {
                    long remaining = deadline - System.nanoTime();
                    if (remaining <= 0) break;
                    RecipePhotoReader.Read read = RecipePhotoReader.read(getContext().getContentResolver(), recognizer, uri,
                        ImageTextReader.MAX_PICKED_BYTES, Math.min(remaining, TimeUnit.SECONDS.toNanos(30)));
                    texts.put(read.text); covers.put(read.cover);
                    if (!read.failed()) anyRead = true;
                    else if (RecipePhotoReader.FAILURE_MEMORY.equals(read.failure)) memory = true;
                }
                if (texts.length() == 0) { call.reject("No readable text was found. Choose clearer recipe images or screenshots."); return; }
                if (!anyRead) {
                    call.reject(memory ? "These images need too much memory. Try fewer or smaller screenshots." : "The images couldn't be read. Choose supported recipe images under 10 MB each.");
                    return;
                }
                JSObject data = new JSObject(); data.put("texts", texts); data.put("covers", covers); call.resolve(data);
            } catch (OutOfMemoryError e) { call.reject("These images need too much memory. Try fewer or smaller screenshots."); }
            catch (Exception e) { call.reject("The images couldn't be read. Choose supported recipe images under 10 MB each."); }
            finally { if (recognizer != null) recognizer.close(); scanning.set(false); }
        });
    }
    /**
     * Takes one photo of a recipe with the phone's camera app and reads its printed text on this
     * phone. The photo stays in the app cache only while it is read, then it is deleted.
     */
    @PluginMethod public void captureImage(PluginCall call) {
        if (!scanning.compareAndSet(false, true)) { call.reject("An image or post is already being read."); return; }
        if (getPermissionState("camera") != PermissionState.GRANTED) {
            requestPermissionForAlias("camera", call, "cameraPermissionResult");
            return;
        }
        launchCamera(call);
    }
    @PermissionCallback private void cameraPermissionResult(PluginCall call) {
        if (call == null) { deletePendingPhoto(); scanning.set(false); return; }
        if (getPermissionState("camera") != PermissionState.GRANTED) {
            scanning.set(false);
            call.reject("Camera access is off. Allow camera access for Dishweaver, or choose an image instead.");
            return;
        }
        launchCamera(call);
    }
    private void launchCamera(PluginCall call) {
        Context context = getContext();
        try {
            File[] leftovers = context.getCacheDir().listFiles((dir, name) -> name.startsWith("recipe-photo-") && name.endsWith(".jpg"));
            if (leftovers != null) for (File old : leftovers) old.delete();
            File photo = File.createTempFile("recipe-photo-", ".jpg", context.getCacheDir());
            pendingPhotoPath = photo.getAbsolutePath();
            Uri output = FileProvider.getUriForFile(context, context.getPackageName() + ".fileprovider", photo);
            Intent intent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
            intent.putExtra(MediaStore.EXTRA_OUTPUT, output);
            intent.setClipData(ClipData.newRawUri("recipe-photo", output));
            intent.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            if (intent.resolveActivity(context.getPackageManager()) == null) throw new IllegalStateException("No camera app");
            startActivityForResult(call, intent, "cameraResult");
        } catch (Exception e) {
            deletePendingPhoto();
            scanning.set(false);
            call.reject("No camera app is available on this device. Choose an image instead.");
        }
    }
    @ActivityCallback private void cameraResult(PluginCall call, ActivityResult result) {
        String path = pendingPhotoPath;
        pendingPhotoPath = null;
        File photo = path == null ? null : new File(path);
        if (call == null) { if (photo != null) photo.delete(); scanning.set(false); return; }
        if (result.getResultCode() != Activity.RESULT_OK) {
            if (photo != null) photo.delete();
            scanning.set(false); JSObject data = new JSObject(); data.put("cancelled", true); call.resolve(data); return;
        }
        if (photo == null || !photo.exists() || photo.length() == 0) {
            if (photo != null) photo.delete();
            scanning.set(false); call.reject("The camera didn't return a photo. Try again, or choose an image instead."); return;
        }
        worker.execute(() -> {
            TextRecognizer recognizer = null; JSArray texts = new JSArray(); JSArray covers = new JSArray();
            try {
                recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
                RecipePhotoReader.Read read = RecipePhotoReader.read(getContext().getContentResolver(), recognizer, Uri.fromFile(photo),
                    RecipePhotoReader.MAX_CAMERA_BYTES, TimeUnit.SECONDS.toNanos(45));
                if (RecipePhotoReader.FAILURE_MEMORY.equals(read.failure)) { call.reject("This photo needs too much memory. Try again with a smaller photo, or choose an image instead."); return; }
                if (read.failed()) { call.reject("That photo couldn't be read. Try again, or choose an image instead."); return; }
                texts.put(read.text); covers.put(read.cover);
                JSObject data = new JSObject(); data.put("texts", texts); data.put("covers", covers); call.resolve(data);
            } catch (OutOfMemoryError e) { call.reject("This photo needs too much memory. Try again with a smaller photo, or choose an image instead."); }
            catch (Exception e) { call.reject("That photo couldn't be read. Try again, or choose an image instead."); }
            finally { if (recognizer != null) recognizer.close(); photo.delete(); scanning.set(false); }
        });
    }
    private void deletePendingPhoto() {
        if (pendingPhotoPath != null) new File(pendingPhotoPath).delete();
        pendingPhotoPath = null;
    }
    @Override protected Bundle saveInstanceState() {
        Bundle state = super.saveInstanceState();
        if (state != null && pendingPhotoPath != null) state.putString("pendingPhoto", pendingPhotoPath);
        return state;
    }
    @Override protected void restoreState(Bundle state) {
        super.restoreState(state);
        pendingPhotoPath = state == null ? null : state.getString("pendingPhoto");
    }
    /** Measures the share of the frame covered by recognized text blocks. */
    private static double textCoverage(Text recognized, int width, int height) {
        if (recognized == null || width <= 0 || height <= 0) return 0d;
        long area = 0;
        for (Text.TextBlock block : recognized.getTextBlocks()) {
            Rect box = block.getBoundingBox();
            if (box == null) continue;
            int left = Math.max(0, box.left), top = Math.max(0, box.top);
            int right = Math.min(width, box.right), bottom = Math.min(height, box.bottom);
            if (right > left && bottom > top) area += (long) (right - left) * (bottom - top);
        }
        return Math.min(1d, (double) area / ((double) width * height));
    }

    /**
     * Keeps up to three distinct, spread-out frames as small JPEG covers, with the least on-screen
     * text first. Each candidate is read on the phone; the frames stay on the phone.
     */
    private static JSArray videoCoverChoices(MediaMetadataRetriever retriever, long durationMs, TextRecognizer recognizer) {
        List<VideoCoverRanking.Candidate> candidates = new ArrayList<>();
        Set<String> seen = new LinkedHashSet<>();
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(30);
        try {
            for (long timeMs : VideoCoverSamples.times(durationMs)) {
                if (VideoCoverRanking.shouldStop(candidates, System.nanoTime() < deadline)) break;
                Bitmap frame = null;
                Task<Text> pending = null;
                try {
                    frame = VideoFrameReader.frame(retriever, timeMs * 1000L, 1280);
                    if (frame == null) continue;
                    String cover = CoverImage.dataUrl(frame);
                    if (cover.isEmpty() || !seen.add(cover)) continue;
                    int score = VideoCoverRanking.UNKNOWN_TEXT;
                    long remaining = deadline - System.nanoTime();
                    if (remaining > 0) {
                        try {
                            pending = recognizer.process(InputImage.fromBitmap(frame, 0));
                            Text recognized = Tasks.await(pending, Math.min(remaining, TimeUnit.SECONDS.toNanos(5)), TimeUnit.NANOSECONDS);
                            score = VideoCoverRanking.textScore(recognized.getText(), textCoverage(recognized, frame.getWidth(), frame.getHeight()));
                        } catch (OutOfMemoryError | Exception ignored) {
                            // Keep this frame as a fallback; measured frames with less text rank first.
                        }
                    }
                    candidates.add(new VideoCoverRanking.Candidate(cover, score, candidates.size()));
                } catch (OutOfMemoryError | Exception ignored) {
                    // A missing cover must not discard the recipe text already read.
                } finally {
                    if (frame != null) {
                        if (pending == null || pending.isComplete()) frame.recycle();
                        else {
                            Bitmap owned = frame;
                            pending.addOnCompleteListener(ignored -> owned.recycle());
                        }
                    }
                }
            }
        } catch (IllegalArgumentException ignored) { }
        JSArray covers = new JSArray();
        for (String cover : VideoCoverRanking.select(candidates)) covers.put(cover);
        return covers;
    }
    @ActivityCallback private void videoResult(PluginCall call, ActivityResult result) {
        if (call == null) { scanning.set(false); return; }
        Uri uri = result.getData() == null ? null : result.getData().getData();
        if (result.getResultCode() != Activity.RESULT_OK || uri == null) { scanning.set(false); JSObject data = new JSObject(); data.put("cancelled", true); call.resolve(data); return; }
        worker.execute(() -> {
            MediaMetadataRetriever retriever = null; TextRecognizer recognizer = null;
            try {
                retriever = new MediaMetadataRetriever(); recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
                retriever.setDataSource(getContext(), uri);
                long duration = Long.parseLong(retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION));
                if (duration <= 0 || duration > 300000) { call.reject("Choose a video no longer than 5 minutes."); return; }
                // Keep the title card and each caption as separate timed frames, so headings
                // from one card do not change how later frames are parsed. The sample list
                // includes the opening title and an early ingredient card, within the 24-frame cap.
                Set<String> lines = new LinkedHashSet<>(); JSArray frames = new JSArray();
                int characters = 0; boolean incomplete = false; String previous = "", previousEnhanced = "";
                long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(90);
                for (long timeMs : VideoTextSamples.times(0, duration)) {
                    long remaining = deadline - System.nanoTime();
                    if (remaining <= 0) { incomplete = true; break; }
                    Bitmap frame = null; Task<Text> pending = null;
                    try {
                        frame = VideoFrameReader.frame(retriever, timeMs * 1000L);
                        if (frame == null) continue;
                        pending = recognizer.process(InputImage.fromBitmap(frame, 0));
                        String text = VideoFrameReader.elements(Tasks.await(pending, Math.min(remaining, TimeUnit.SECONDS.toNanos(20)), TimeUnit.NANOSECONDS));
                        // The contrast pass sharpens white captions and amount cards laid over busy
                        // backgrounds; it only runs on frames that already hold readable text.
                        long left = deadline - System.nanoTime();
                        String enhanced = text.isEmpty() || left <= 0 ? "" : VideoFrameReader.contrastRead(recognizer, frame, Math.min(left, TimeUnit.SECONDS.toNanos(20)));
                        if (enhanced.equals(text)) enhanced = "";
                        if (text.isEmpty() && enhanced.isEmpty()) continue;
                        if (text.equals(previous) && enhanced.equals(previousEnhanced)) continue;
                        if (text.length() > 8000 || enhanced.length() > 8000 || characters + text.length() + enhanced.length() > 24000) { incomplete = true; break; }
                        JSObject value = new JSObject(); value.put("startMs", timeMs); value.put("text", text);
                        if (!enhanced.isEmpty()) value.put("enhanced", enhanced);
                        frames.put(value);
                        characters += text.length() + enhanced.length(); previous = text; previousEnhanced = enhanced;
                        for (String line : (text + "\n" + enhanced).split("\n")) {
                            String clean = line.trim();
                            if (!clean.isEmpty()) lines.add(clean);
                        }
                    } catch (OutOfMemoryError | Exception error) {
                        // Keep the other frames; the draft will show that some frames were unreadable.
                        incomplete = true;
                    } finally {
                        // A timeout does not cancel ML Kit's in-flight read of this bitmap.
                        if (frame != null) {
                            if (pending == null || pending.isComplete()) frame.recycle();
                            else { Bitmap owned = frame; pending.addOnCompleteListener(ignored -> owned.recycle()); }
                        }
                    }
                }
                JSObject data = new JSObject(); data.put("text", String.join("\n", lines));
                data.put("videoFrames", frames); data.put("videoTextIncomplete", incomplete);
                if (incomplete) data.put("videoTextMessage", "Some video frames couldn't be read; printed ingredients or steps may be missing.");
                data.put("covers", videoCoverChoices(retriever, duration, recognizer));
                call.resolve(data);
            } catch (OutOfMemoryError e) { call.reject("This video needs more memory than is available. Try a smaller video or paste the caption."); }
            catch (Exception e) { call.reject("The video's on-screen text couldn't be read. Try a saved MP4, or paste the caption."); }
            finally { if (recognizer != null) recognizer.close(); try { if (retriever != null) retriever.release(); } catch (Exception ignored) {} scanning.set(false); }
        });
    }
    private static JSObject speechData(SpeechBridge.Outcome outcome) {
        JSObject data = new JSObject();
        data.put("status", outcome.status); data.put("mode", outcome.mode);
        data.put("completed", outcome.completed); data.put("noSpeech", outcome.noSpeech);
        data.put("truncated", outcome.truncated);
        data.put("elapsedMs", outcome.elapsedMs); data.put("errorCode", outcome.errorCode);
        if (!outcome.message.isEmpty()) data.put("message", outcome.message);
        return data;
    }
    /** A missing or broken alpha SDK still resolves with a friendly outcome instead of hanging or crashing. */
    private static JSObject speechSdkUnavailable(int mode) {
        JSObject data = new JSObject();
        data.put("status", "unavailable"); data.put("mode", mode == SpeechBridge.MODE_ADVANCED ? "advanced" : "basic");
        data.put("completed", false); data.put("noSpeech", false); data.put("truncated", false);
        data.put("errorCode", "SPEECH_SDK_UNAVAILABLE");
        data.put("message", "Speech recognition isn't available on this phone right now. Printed recipe text and captions still work.");
        return data;
    }
    private static SpeechBridge.Outcome speechStatusSafe(int mode) {
        try { return SpeechBridge.status(mode); }
        catch (LinkageError | RuntimeException error) { return null; }
    }
    @PluginMethod public void speechStatus(PluginCall call) {
        int mode = call.getInt("mode", SpeechBridge.MODE_ADVANCED);
        worker.execute(() -> {
            try { call.resolve(speechData(SpeechBridge.status(mode))); }
            catch (LinkageError | RuntimeException error) { call.resolve(speechSdkUnavailable(mode)); }
        });
    }
    @PluginMethod public void downloadSpeech(PluginCall call) {
        int mode = call.getInt("mode", SpeechBridge.MODE_ADVANCED);
        worker.execute(() -> {
            try {
                SpeechBridge.Outcome outcome = SpeechBridge.download(mode, (downloaded, total, complete) -> {
                    JSObject data = new JSObject();
                    data.put("mode", mode == SpeechBridge.MODE_ADVANCED ? "advanced" : "basic");
                    data.put("downloadedBytes", Math.max(0, downloaded)); data.put("totalBytes", Math.max(0, total)); data.put("complete", complete);
                    notifyListeners("speechDownload", data);
                });
                call.resolve(speechData(outcome));
            } catch (LinkageError | RuntimeException error) { call.resolve(speechSdkUnavailable(mode)); }
        });
    }
    @PluginMethod public void requestSpeechPermission(PluginCall call) {
        if (getPermissionState("audio") == PermissionState.GRANTED) {
            JSObject data = new JSObject(); data.put("granted", true); call.resolve(data); return;
        }
        requestPermissionForAlias("audio", call, "audioPermissionResult");
    }
    @PermissionCallback private void audioPermissionResult(PluginCall call) {
        if (call == null) return;
        JSObject data = new JSObject();
        data.put("granted", getPermissionState("audio") == PermissionState.GRANTED);
        call.resolve(data);
    }
    /**
     * Downloads the post's own creator-offered media, transcribes it on this phone and deletes it.
     * Never accepts a playback-only address, never logs the signed URL and never leaves the file behind.
     */
    @PluginMethod public void transcribeMedia(PluginCall call) {
        String address = call.getString("url", "");
        String source = call.getString("sourceUrl", "");
        long rangeStart = call.getData().optLong("startMs", -1L);
        long rangeEnd = call.getData().optLong("endMs", -1L);
        boolean readVideoText = call.getBoolean("readVideoText", false);
        boolean selectedWindow = rangeStart >= 0 || rangeEnd >= 0;
        boolean resolved = false;
        try { TikTokPosts.id(source); resolved = true; } catch (Exception ignored) { }
        if (!resolved && !SourceUrls.facebookPost(source)) { call.reject("Open a resolved TikTok or Facebook post before transcribing its audio.", "SPEECH_SOURCE"); return; }
        if (selectedWindow && (rangeStart < 0 || rangeEnd <= rangeStart || rangeEnd - rangeStart > SourceAudio.MAX_DURATION_MS)) {
            call.reject("Choose a start before the end, with at most ten minutes of video.", "SPEECH_RANGE"); return;
        }
        boolean speechPermission = getPermissionState("audio") == PermissionState.GRANTED;
        if (!speechPermission && !readVideoText) {
            JSObject data = new JSObject(); data.put("needsPermission", true); call.resolve(data); return;
        }
        if (transcribing) { call.reject("Audio is already being transcribed.", "SPEECH_BUSY"); return; }
        transcribing = true;
        worker.execute(() -> {
            SourceAudio.Media media = null;
            File window = null;
            try {
                // OCR uses the bundled recognizer and also works without speech setup/permission.
                int mode = SpeechBridge.MODE_ADVANCED;
                boolean speechReady = false;
                if (speechPermission) {
                    SpeechBridge.Outcome ready = speechStatusSafe(SpeechBridge.MODE_ADVANCED);
                    speechReady = ready != null && "available".equals(ready.status);
                    if (!speechReady) {
                        SpeechBridge.Outcome basic = speechStatusSafe(SpeechBridge.MODE_BASIC);
                        if (basic != null && "available".equals(basic.status)) { mode = SpeechBridge.MODE_BASIC; speechReady = true; }
                    }
                }
                if (speechPermission && !speechReady && !readVideoText) {
                    JSObject data = new JSObject(); data.put("needsSetup", true); call.resolve(data); return;
                }
                media = SourceAudio.download(getContext(), address, userAgent, source, readVideoText, selectedWindow);
                long offsetMs = selectedWindow ? rangeStart : 0;
                long endMs = selectedWindow ? rangeEnd : media.durationMs;
                if (endMs > media.durationMs + 1000) throw new IllegalArgumentException("That end time is past the end of the post.");
                endMs = Math.min(endMs, media.durationMs);
                if (endMs <= offsetMs) throw new IllegalArgumentException("Choose a recipe window inside the video.");
                VideoTextReader.Result video = readVideoText ? VideoTextReader.read(media.file, offsetMs, endMs) : null;
                JSObject data = new JSObject();
                if (!media.hasAudio) { data.put("noSpeech", true); data.put("completed", true); data.put("status", "complete"); }
                else if (!speechPermission) data.put("needsPermission", true);
                else if (!speechReady) data.put("needsSetup", true);
                else {
                    try {
                        File audio = media.file;
                        if (selectedWindow) { window = SourceAudio.extractRange(getContext(), media.file, offsetMs, endMs); audio = window; }
                        SpeechBridge.Outcome outcome = SpeechBridge.transcribe(audio, mode, new AtomicBoolean(false), offsetMs);
                        data = speechData(outcome);
                        JSArray segments = new JSArray(); JSArray starts = new JSArray(); StringBuilder transcript = new StringBuilder();
                        for (int index = 0; index < outcome.segments.size(); index++) {
                            String segment = outcome.segments.get(index); segments.put(segment);
                            Long start = index < outcome.segmentStartMs.size() ? outcome.segmentStartMs.get(index) : null;
                            starts.put(start == null ? 0L : start.longValue());
                            if (transcript.length() > 0) transcript.append(' ');
                            transcript.append(segment);
                        }
                        data.put("segments", segments); data.put("segmentStartMs", starts); data.put("transcript", transcript.toString());
                    } catch (LinkageError | Exception error) {
                        // A speech SDK failure must not discard the text already read from the video.
                        data.put("status", error instanceof LinkageError ? "unavailable" : "error"); data.put("completed", false);
                        data.put("errorCode", error instanceof LinkageError ? "SPEECH_SDK_UNAVAILABLE" : "SPEECH_ERROR");
                        data.put("message", "The audio couldn't be transcribed. Any printed recipe text was kept.");
                    }
                }
                data.put("bytes", media.bytes); data.put("durationMs", media.durationMs); data.put("sourceUrl", source);
                data.put("rangeStartMs", offsetMs); data.put("rangeEndMs", endMs);
                if (video != null) {
                    JSArray frames = new JSArray();
                    for (VideoTextReader.Frame frame : video.frames) {
                        JSObject value = new JSObject(); value.put("startMs", frame.startMs); value.put("text", frame.text);
                        if (!frame.enhanced.isEmpty()) value.put("enhanced", frame.enhanced);
                        frames.put(value);
                    }
                    data.put("videoFrames", frames); data.put("videoTextIncomplete", video.incomplete); data.put("videoTextMessage", video.message);
                }
                call.resolve(data);
            } catch (LinkageError error) {
                call.reject("Speech recognition isn't available on this phone right now. Try printed text or the caption instead.", "SPEECH_SDK_UNAVAILABLE");
            } catch (Exception e) {
                call.reject(e.getMessage() == null ? "The post's audio couldn't be transcribed." : e.getMessage(), "SPEECH_MEDIA");
            } finally {
                SourceAudio.delete(window);
                SourceAudio.delete(media == null ? null : media.file);
                transcribing = false;
            }
        });
    }
    @Override protected void handleOnPause() { recipeAi.setForeground(false); qwen.setForeground(false); }
    @Override protected void handleOnResume() { recipeAi.setForeground(true); qwen.setForeground(true); }
    @Override protected void handleOnDestroy() { recipeAi.close(); qwen.close(); worker.execute(() -> database.close()); worker.shutdown(); }
}
