package app.reelcipe.cookbook;

import android.graphics.Bitmap;
import android.media.MediaMetadataRetriever;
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
        final String enhanced;
        Frame(long startMs, String text, String enhanced) { this.startMs = startMs; this.text = text; this.enhanced = enhanced; }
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
            String previous = "", previousEnhanced = "";
            for (long timeMs : times) {
                long remaining = deadline - System.nanoTime();
                if (remaining <= 0) throw new IllegalStateException("The video text scan reached its time limit.");
                Bitmap frame = VideoFrameReader.frame(retriever, timeMs * 1000L);
                if (frame == null) { result.incomplete = true; continue; }
                Task<Text> pending = null;
                try {
                    pending = recognizer.process(InputImage.fromBitmap(frame, 0));
                    String text = VideoFrameReader.elements(Tasks.await(pending, Math.min(remaining, TimeUnit.SECONDS.toNanos(15)), TimeUnit.NANOSECONDS));
                    long left = deadline - System.nanoTime();
                    String enhanced = text.isEmpty() || left <= 0 ? "" : VideoFrameReader.contrastRead(recognizer, frame, Math.min(left, TimeUnit.SECONDS.toNanos(15)));
                    if (enhanced.equals(text)) enhanced = "";
                    if (text.isEmpty() && enhanced.isEmpty()) continue;
                    if (text.equals(previous) && enhanced.equals(previousEnhanced)) continue;
                    if (text.length() > 8000 || enhanced.length() > 8000 || characters + text.length() + enhanced.length() > 24000) {
                        result.incomplete = true; result.message = "The video text scan reached its text limit; some printed details may be missing."; break;
                    }
                    result.frames.add(new Frame(timeMs, text, enhanced));
                    characters += text.length() + enhanced.length(); previous = text; previousEnhanced = enhanced;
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
