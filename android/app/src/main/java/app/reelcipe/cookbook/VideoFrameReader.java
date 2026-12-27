package app.reelcipe.cookbook;

import android.graphics.Bitmap;
import android.graphics.Color;
import android.media.MediaMetadataRetriever;
import android.os.Build;
import com.google.android.gms.tasks.Task;
import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognizer;
import java.util.ArrayDeque;
import java.util.concurrent.TimeUnit;

/** Decodes one sampled video frame and prepares a high-contrast view for white on-screen text. */
final class VideoFrameReader {
    /** Divides the shorter frame side to size the local-contrast window. */
    private static final int CONTRAST_WINDOW = 180;
    private static final int CONTRAST_GAIN = 5;

    private VideoFrameReader() { }

    /** Decodes one frame, scaled down to fit when the source is larger than 1920 px. */
    static Bitmap frame(MediaMetadataRetriever retriever, long timeUs) {
        return frame(retriever, timeUs, 1920);
    }

    /** Decodes one frame, scaled down to fit when the source is larger than maxSide px. */
    static Bitmap frame(MediaMetadataRetriever retriever, long timeUs, int maxSide) {
        return Build.VERSION.SDK_INT >= 27
            ? retriever.getScaledFrameAtTime(timeUs, MediaMetadataRetriever.OPTION_CLOSEST, maxSide, maxSide)
            : retriever.getFrameAtTime(timeUs, MediaMetadataRetriever.OPTION_CLOSEST);
    }

    /** Joins recognized words on each line with one space so "2 cups" does not become "2cups". */
    static String elements(Text recognized) {
        StringBuilder joined = new StringBuilder();
        for (Text.TextBlock block : recognized.getTextBlocks()) {
            for (Text.Line line : block.getLines()) {
                StringBuilder value = new StringBuilder();
                for (Text.Element element : line.getElements()) {
                    String word = element.getText().trim();
                    if (word.isEmpty()) continue;
                    if (value.length() > 0) value.append(' ');
                    value.append(word);
                }
                String text = value.length() > 0 ? value.toString() : line.getText().trim();
                if (text.isEmpty()) continue;
                if (joined.length() > 0) joined.append('\n');
                joined.append(text);
            }
        }
        return joined.toString();
    }

    /**
     * Reads a contrast view of the same frame, which sharpens white captions and amount cards
     * laid over busy backgrounds. Returns "" when the contrast view cannot be read.
     */
    static String contrastRead(TextRecognizer recognizer, Bitmap frame, long timeoutNanos) {
        Bitmap contrast = null; Task<Text> pending = null;
        try {
            contrast = localContrast(frame);
            pending = recognizer.process(InputImage.fromBitmap(contrast, 0));
            return elements(Tasks.await(pending, timeoutNanos, TimeUnit.NANOSECONDS));
        } catch (OutOfMemoryError | Exception ignored) {
            return "";
        } finally {
            // A timeout does not cancel ML Kit's access to this bitmap.
            if (contrast != null) {
                if (pending == null || pending.isComplete()) contrast.recycle();
                else { Bitmap owned = contrast; pending.addOnCompleteListener(ignored -> owned.recycle()); }
            }
        }
    }

    /**
     * Keeps thin bright text strokes and removes large bright or busy background areas
     * (white bread, linen, flour), so white captions and amount cards read more clearly.
     */
    static Bitmap localContrast(Bitmap source) {
        int width = source.getWidth(), height = source.getHeight();
        int radius = Math.max(2, Math.round(Math.min(width, height) / (float) CONTRAST_WINDOW));
        int[] pixels = new int[width * height];
        source.getPixels(pixels, 0, width, 0, 0, width, height);
        int[] gray = new int[pixels.length];
        for (int index = 0; index < pixels.length; index++) {
            int color = pixels[index];
            gray[index] = (Color.red(color) * 30 + Color.green(color) * 59 + Color.blue(color) * 11) / 100;
        }
        int[] opened = filter(filter(gray, width, height, radius, false), width, height, radius, true);
        // Reuse the pixel buffer for the result to keep peak memory lower on large frames.
        for (int index = 0; index < pixels.length; index++) {
            int level = Math.max(0, Math.min(255, (gray[index] - opened[index]) * CONTRAST_GAIN));
            pixels[index] = Color.rgb(level, level, level);
        }
        return Bitmap.createBitmap(pixels, width, height, Bitmap.Config.ARGB_8888);
    }

    /** Sliding minimum or maximum over a square window, in linear time per pass. */
    static int[] filter(int[] source, int width, int height, int radius, boolean max) {
        int[] temp = new int[source.length], out = new int[source.length];
        ArrayDeque<Integer> queue = new ArrayDeque<>();
        for (int y = 0; y < height; y++) {
            int row = y * width; queue.clear();
            for (int x = 0; x < width + radius; x++) {
                if (x < width) {
                    int value = source[row + x];
                    while (!queue.isEmpty() && (max ? source[row + queue.peekLast()] <= value : source[row + queue.peekLast()] >= value)) queue.removeLast();
                    queue.addLast(x);
                }
                if (queue.peekFirst() < x - 2 * radius) queue.removeFirst();
                int target = x - radius;
                if (target >= 0 && target < width) temp[row + target] = source[row + queue.peekFirst()];
            }
        }
        for (int x = 0; x < width; x++) {
            queue.clear();
            for (int y = 0; y < height + radius; y++) {
                if (y < height) {
                    int value = temp[y * width + x];
                    while (!queue.isEmpty() && (max ? temp[queue.peekLast() * width + x] <= value : temp[queue.peekLast() * width + x] >= value)) queue.removeLast();
                    queue.addLast(y);
                }
                if (queue.peekFirst() < y - 2 * radius) queue.removeFirst();
                int target = y - radius;
                if (target >= 0 && target < height) out[target * width + x] = temp[queue.peekFirst() * width + x];
            }
        }
        return out;
    }
}
