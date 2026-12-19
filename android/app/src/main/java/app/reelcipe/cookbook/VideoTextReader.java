package app.reelcipe.cookbook;

import android.graphics.Bitmap;
import android.media.MediaMetadataRetriever;
import android.os.Build;
import com.google.android.gms.tasks.Task;
import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;
import java.io.File;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;

/** Reads sampled frames from the already downloaded private file. Never fetches a URL. */
final class VideoTextReader {
    static final class Frame {
        final long startMs;
        final String text;
        Frame(long startMs, String text) { this.startMs = startMs; this.text = text; }
    }
    static final class Result {
        final List<Frame> frames = new ArrayList<>();
        boolean incomplete;
        String message = "";
    }
    static Result read(File file, long startMs, long endMs) {
        Result result = new Result();
        MediaMetadataRetriever retriever = new MediaMetadataRetriever();
        TextRecognizer recognizer = null;
        try {
            List<Long> times = VideoTextSamples.times(startMs, endMs);
            retriever.setDataSource(file.getAbsolutePath());
            // Audio-only media is valid speech input, with no video frames to read.
            if (!"yes".equals(retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_VIDEO))) return result;
            recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
            long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(60);
            int characters = 0;
            String previous = "";
            for (long timeMs : times) {
                long remaining = deadline - System.nanoTime();
                if (remaining <= 0) throw new IllegalStateException("The video text scan reached its time limit.");
                Bitmap frame = Build.VERSION.SDK_INT >= 27
                    ? retriever.getScaledFrameAtTime(timeMs * 1000L, MediaMetadataRetriever.OPTION_CLOSEST, 1280, 1280)
                    : retriever.getFrameAtTime(timeMs * 1000L, MediaMetadataRetriever.OPTION_CLOSEST);
                if (frame == null) { result.incomplete = true; continue; }
                Task<Text> pending = null;
                try {
                    pending = recognizer.process(InputImage.fromBitmap(frame, 0));
                    String text = Tasks.await(pending, Math.min(remaining, TimeUnit.SECONDS.toNanos(15)), TimeUnit.NANOSECONDS).getText().trim();
                    if (text.isEmpty() || text.equals(previous)) continue;
                    if (text.length() > 8000 || characters + text.length() > 24000) {
                        result.incomplete = true; result.message = "The video text scan reached its text limit; some printed details may be missing."; break;
                    }
                    result.frames.add(new Frame(timeMs, text));
                    characters += text.length(); previous = text;
                } finally {
                    // A timeout does not cancel ML Kit's access to this bitmap.
                    if (pending == null || pending.isComplete()) frame.recycle();
                    else { Bitmap owned = frame; pending.addOnCompleteListener(ignored -> owned.recycle()); }
                }
            }
            if (result.incomplete && result.message.isEmpty()) result.message = "Some video frames couldn't be read; printed details may be missing.";
        } catch (OutOfMemoryError | Exception error) {
            result.incomplete = true;
            result.message = "The on-device video text scan was interrupted. Any recognized text was kept; some printed details may be missing.";
        } finally {
            if (recognizer != null) recognizer.close();
            try { retriever.release(); } catch (Exception ignored) { }
        }
        return result;
    }
}
