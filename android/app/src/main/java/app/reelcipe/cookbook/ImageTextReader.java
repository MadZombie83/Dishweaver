package app.reelcipe.cookbook;

import android.content.ContentResolver;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Matrix;
import android.media.ExifInterface;
import android.net.Uri;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;

final class ImageTextReader {
    static int sampleSize(int width, int height) {
        if (width <= 0 || height <= 0 || width > 30000 || height > 30000 || (long) width * height > 100000000) throw new IllegalArgumentException("Unsupported image dimensions");
        int sample = 1;
        while ((width + sample - 1) / sample > 2048 || (height + sample - 1) / sample > 2048) sample *= 2;
        return sample;
    }
    /** Chosen screenshots and photos stay under 10 MB. */
    static final long MAX_PICKED_BYTES = 10000000L;
    static Bitmap read(ContentResolver resolver, Uri uri) throws IOException {
        return read(resolver, uri, MAX_PICKED_BYTES);
    }
    static Bitmap read(ContentResolver resolver, Uri uri, long maxBytes) throws IOException {
        if (maxBytes <= 0) throw new IOException("Unsupported image size limit");
        if (!"content".equals(uri.getScheme()) && !"file".equals(uri.getScheme())) throw new IOException("Unsupported file URI");
        byte[] bytes;
        try (InputStream input = resolver.openInputStream(uri); ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            if (input == null) throw new IOException("Unavailable image");
            byte[] chunk = new byte[8192]; int count;
            while ((count = input.read(chunk)) != -1) {
                if (output.size() + (long) count > maxBytes) throw new IOException("Image exceeds size limit");
                output.write(chunk, 0, count);
            }
            bytes = output.toByteArray();
        }
        BitmapFactory.Options options = new BitmapFactory.Options(); options.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(bytes, 0, bytes.length, options);
        options.inSampleSize = sampleSize(options.outWidth, options.outHeight); options.inJustDecodeBounds = false;
        Bitmap bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.length, options);
        if (bitmap == null) throw new IOException("Unsupported image format");
        try {
            int orientation = ExifInterface.ORIENTATION_NORMAL;
            try (InputStream metadata = new ByteArrayInputStream(bytes)) {
                orientation = new ExifInterface(metadata).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL);
            } catch (IOException ignored) { /* Screenshots may have no EXIF metadata. */ }
            Matrix transform = new Matrix();
            switch (orientation) {
                case ExifInterface.ORIENTATION_FLIP_HORIZONTAL: transform.setScale(-1, 1); break;
                case ExifInterface.ORIENTATION_ROTATE_180: transform.setRotate(180); break;
                case ExifInterface.ORIENTATION_FLIP_VERTICAL: transform.setScale(1, -1); break;
                case ExifInterface.ORIENTATION_TRANSPOSE: transform.setRotate(90); transform.postScale(-1, 1); break;
                case ExifInterface.ORIENTATION_ROTATE_90: transform.setRotate(90); break;
                case ExifInterface.ORIENTATION_TRANSVERSE: transform.setRotate(-90); transform.postScale(-1, 1); break;
                case ExifInterface.ORIENTATION_ROTATE_270: transform.setRotate(-90); break;
                default: break;
            }
            if (transform.isIdentity()) return bitmap;
            Bitmap oriented = Bitmap.createBitmap(bitmap, 0, 0, bitmap.getWidth(), bitmap.getHeight(), transform, true);
            if (oriented != bitmap) bitmap.recycle();
            return oriented;
        } catch (RuntimeException | Error e) { bitmap.recycle(); throw e; }
    }
}
