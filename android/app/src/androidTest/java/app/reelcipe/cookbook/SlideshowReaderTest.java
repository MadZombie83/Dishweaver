package app.reelcipe.cookbook;

import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import androidx.test.core.app.ActivityScenario;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.lifecycle.Lifecycle;
import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.Assume;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.TimeUnit;
import static org.junit.Assert.*;

public class SlideshowReaderTest {
    private static final String SOURCE = "https://www.tiktok.com/@cozy_coup/photo/7688501992087473439";
    @Test public void actualRecipeImagesRunThroughBundledOcr() throws Exception {
        Assume.assumeTrue("1".equals(InstrumentationRegistry.getArguments().getString("offlineSlides")));
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        JSONArray slides = new JSONArray();
        TextRecognizer recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
        try {
            for (int index = 1; index <= 6; index++) {
                Bitmap bitmap = BitmapFactory.decodeFile(new File(context.getExternalFilesDir("slide-fixtures"), index + ".jpg").getPath());
                assertNotNull("Missing local test image " + index, bitmap);
                try {
                    Text text = Tasks.await(recognizer.process(InputImage.fromBitmap(bitmap, 0)), 30, TimeUnit.SECONDS);
                    JSONObject slide = new JSONObject(); slide.put("index", index); slide.put("text", RecipeSlideReader.read(text)); slide.put("raw", text.getText()); slides.put(slide);
                } finally { bitmap.recycle(); }
            }
            write(context, "slide-ocr.json", slides.toString(2));
            for (int index = 1; index < slides.length(); index++) { String text = slides.getJSONObject(index).getString("text"); assertTrue("Missing ingredients in " + (index + 1) + ": " + text, text.contains("Ingredients")); assertTrue("Missing instructions in " + (index + 1) + ": " + text, text.contains("Instructions")); }
        } finally { recognizer.close(); }
    }
    @Test public void publicPlayerReadsAllSixSlidesWithoutManualNavigation() throws Exception {
        Assume.assumeTrue("1".equals(InstrumentationRegistry.getArguments().getString("liveSlideshow")));
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        Intent intent = new Intent(context, PublicPostActivity.class); intent.putExtra("sourceUrl", SOURCE); intent.putExtra("automatic", true);
        try (ActivityScenario<PublicPostActivity> scenario = ActivityScenario.launchActivityForResult(intent)) {
            long deadline = System.currentTimeMillis() + 140000;
            while (scenario.getState() != Lifecycle.State.DESTROYED && System.currentTimeMillis() < deadline) Thread.sleep(200);
            assertEquals(Lifecycle.State.DESTROYED, scenario.getState());
            Intent result = scenario.getResult().getResultData(); assertNotNull(result);
            JSONArray slides = new JSONArray(result.getStringExtra("slidesJson"));
            JSONObject output = new JSONObject(); output.put("slides", slides); output.put("text", result.getStringExtra("text")); output.put("totalSlides", result.getIntExtra("totalSlides", 0)); output.put("slidesComplete", result.getBooleanExtra("slidesComplete", false));
            write(context, "slide-live.json", output.toString(2));
            assertEquals(6, slides.length()); assertEquals(6, result.getIntExtra("totalSlides", 0)); assertTrue(result.getBooleanExtra("slidesComplete", false));
            for (int index = 1; index < slides.length(); index++) {
                assertEquals(index + 1, slides.getJSONObject(index).getInt("index"));
                assertTrue(slides.getJSONObject(index).getString("text").contains("Ingredients")); assertTrue(slides.getJSONObject(index).getString("text").contains("Instructions"));
            }
        }
    }
    private static void write(Context context, String name, String text) throws Exception {
        try (FileOutputStream output = new FileOutputStream(new File(context.getExternalFilesDir(null), name))) { output.write(text.getBytes(StandardCharsets.UTF_8)); }
    }
}
