package app.reelcipe.cookbook;

import android.content.ContentResolver;
import android.graphics.Bitmap;
import android.net.Uri;
import com.google.android.gms.tasks.Task;
import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognizer;

/**
 * Reads printed recipe text and makes a small cover from one chosen image or one photo taken
 * with the camera. Everything stays on the phone.
 */
final class RecipePhotoReader {
    /** Camera photos can be larger than chosen screenshots and images. */
    static final long MAX_CAMERA_BYTES = 32000000L;
    static final int MAX_TEXT = 24000;
    /** Failure reasons, so an unreadable image is not reported as one with no text. */
    static final String FAILURE_MEMORY = "memory";
    static final String FAILURE_UNREADABLE = "unreadable";

    static final class Read {
        final String text;
        final String cover;
        final String failure;
        Read(String text, String cover, String failure) { this.text = text; this.cover = cover; this.failure = failure; }
        boolean failed() { return !failure.isEmpty(); }
    }

    private RecipePhotoReader() { }

    /**
     * Reads one image. A readable image returns its text (which may be empty) and a cover.
     * A failed read returns empty text and cover with a failure reason instead of throwing.
     */
    static Read read(ContentResolver resolver, TextRecognizer recognizer, Uri uri, long maxBytes, long timeoutNanos) {
        Bitmap image = null; Task<Text> pending = null;
        try {
            image = ImageTextReader.read(resolver, uri, maxBytes);
            String cover = CoverImage.dataUrl(image);
            pending = recognizer.process(InputImage.fromBitmap(image, 0));
            String text = Tasks.await(pending, timeoutNanos, java.util.concurrent.TimeUnit.NANOSECONDS).getText().trim();
            if (text.length() > MAX_TEXT) text = text.substring(0, MAX_TEXT);
            return new Read(text, cover, "");
        } catch (OutOfMemoryError error) {
            return new Read("", "", FAILURE_MEMORY);
        } catch (Exception error) {
            return new Read("", "", FAILURE_UNREADABLE);
        } finally {
            // A timeout does not cancel ML Kit's access to this bitmap.
            if (image != null) {
                Bitmap owned = image;
                if (pending == null || pending.isComplete()) owned.recycle();
                else pending.addOnCompleteListener(ignored -> owned.recycle());
            }
        }
    }
}
