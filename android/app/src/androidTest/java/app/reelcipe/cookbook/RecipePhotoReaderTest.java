package app.reelcipe.cookbook;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.net.Uri;
import androidx.core.content.FileProvider;
import androidx.test.platform.app.InstrumentationRegistry;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;
import java.io.File;
import java.io.FileOutputStream;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import org.junit.Test;

/** A generated recipe-card JPEG exercises the same on-device reader that reads camera photos. */
public class RecipePhotoReaderTest {
    @Test public void cameraStylePhotoReadsRecipeTextAndKeepsASmallCover() throws Exception {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        File photo = new File(context.getCacheDir(), "photo-reader-test-" + UUID.randomUUID() + ".jpg");
        Bitmap card = Bitmap.createBitmap(1400, 900, Bitmap.Config.ARGB_8888);
        try {
            Canvas canvas = new Canvas(card);
            canvas.drawColor(Color.WHITE);
            Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
            paint.setColor(Color.BLACK);
            paint.setTextSize(52); paint.setTypeface(Typeface.DEFAULT_BOLD);
            canvas.drawText("Pancakes", 70, 120, paint);
            paint.setTextSize(38); paint.setTypeface(Typeface.DEFAULT);
            canvas.drawText("Ingredients", 70, 230, paint);
            canvas.drawText("2 eggs", 70, 300, paint);
            canvas.drawText("1 cup milk", 70, 360, paint);
            canvas.drawText("Instructions", 70, 470, paint);
            canvas.drawText("Mix the batter.", 70, 540, paint);
            canvas.drawText("Cook for 5 minutes.", 70, 600, paint);
            try (FileOutputStream output = new FileOutputStream(photo)) {
                assertTrue(card.compress(Bitmap.CompressFormat.JPEG, 90, output));
            }
        } finally {
            card.recycle();
        }
        TextRecognizer recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
        try {
            RecipePhotoReader.Read read = RecipePhotoReader.read(context.getContentResolver(), recognizer,
                Uri.fromFile(photo), RecipePhotoReader.MAX_CAMERA_BYTES, TimeUnit.SECONDS.toNanos(30));
            assertTrue(read.text, read.text.contains("Pancakes"));
            assertTrue(read.text, read.text.contains("2 eggs"));
            assertTrue(read.text, read.text.contains("5 minutes"));
            assertTrue(read.cover.startsWith("data:image/jpeg;base64,"));
            assertTrue(read.failure, !read.failed());
            // The camera app writes to a FileProvider content URI in the app cache, not a file path.
            Uri shared = FileProvider.getUriForFile(context, context.getPackageName() + ".fileprovider", photo);
            RecipePhotoReader.Read viaProvider = RecipePhotoReader.read(context.getContentResolver(), recognizer,
                shared, RecipePhotoReader.MAX_CAMERA_BYTES, TimeUnit.SECONDS.toNanos(30));
            assertTrue(viaProvider.text, viaProvider.text.contains("Pancakes"));
            assertTrue(viaProvider.cover.startsWith("data:image/jpeg;base64,"));
            assertTrue(viaProvider.failure, !viaProvider.failed());
            // An unreadable or oversize image is reported as a failed read, not as a photo with no text.
            RecipePhotoReader.Read tooLarge = RecipePhotoReader.read(context.getContentResolver(), recognizer,
                shared, 10, TimeUnit.SECONDS.toNanos(5));
            assertTrue(tooLarge.failed());
            assertEquals(RecipePhotoReader.FAILURE_UNREADABLE, tooLarge.failure);
            assertEquals("", tooLarge.text);
            assertEquals("", tooLarge.cover);
            RecipePhotoReader.Read missing = RecipePhotoReader.read(context.getContentResolver(), recognizer,
                Uri.fromFile(new File(context.getCacheDir(), "missing-" + UUID.randomUUID() + ".jpg")),
                RecipePhotoReader.MAX_CAMERA_BYTES, TimeUnit.SECONDS.toNanos(5));
            assertTrue(missing.failed());
            assertEquals(RecipePhotoReader.FAILURE_UNREADABLE, missing.failure);
            assertEquals("", missing.text);
            assertEquals("", missing.cover);
        } finally {
            recognizer.close();
            photo.delete();
        }
    }
}
