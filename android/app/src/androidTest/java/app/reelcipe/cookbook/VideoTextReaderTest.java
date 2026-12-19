package app.reelcipe.cookbook;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.media.Image;
import android.media.MediaCodec;
import android.media.MediaCodecInfo;
import android.media.MediaFormat;
import android.media.MediaMuxer;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Test;
import java.io.File;
import java.nio.ByteBuffer;
import java.util.UUID;
import static org.junit.Assert.*;

/** A generated silent MP4 exercises real frame decoding and bundled OCR, with no server/model. */
public class VideoTextReaderTest {
    private static final int WIDTH = 640, HEIGHT = 480;
    @Test public void silentVideoReadsOpeningIngredientsAndLaterMethodAndRespectsAWindow() throws Exception {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        File file = new File(context.getCacheDir(), "video-text-test-" + UUID.randomUUID() + ".mp4");
        try {
            createFixture(file);
            SourceAudio.MediaInfo info = SourceAudio.inspect(file, "video/mp4", true, false);
            assertFalse("The fixture must prove OCR works without an audio track", info.hasAudio);
            VideoTextReader.Result full = VideoTextReader.read(file, 0, info.durationMs);
            assertFalse(full.message, full.incomplete);
            String text = full.frames.stream().map(frame -> frame.text).reduce("", (a,b) -> a+"\n"+b);
            assertTrue(text, text.contains("Pancakes"));
            assertTrue(text, text.contains("2 eggs"));
            assertTrue(text, text.contains("1 cup milk"));
            assertTrue(text, text.contains("Cook for 5 minutes"));
            assertEquals(0, full.frames.get(0).startMs);
            VideoTextReader.Result later = VideoTextReader.read(file, 3000, info.durationMs);
            assertFalse(later.message, later.incomplete);
            String laterText = later.frames.stream().map(frame -> frame.text).reduce("", (a,b) -> a+"\n"+b);
            assertTrue(laterText, laterText.contains("Cook for 5 minutes"));
            assertFalse(laterText, laterText.contains("2 eggs"));
            for (VideoTextReader.Frame frame : later.frames) assertTrue(frame.startMs >= 3000);
            try { SourceAudio.inspect(file,"video/mp4",false,false); fail("Speech-only mode accepted video with no audio"); }
            catch(IllegalArgumentException expected) { }
        } finally { file.delete(); }
    }
    private static Bitmap page(String... lines) {
        Bitmap bitmap = Bitmap.createBitmap(WIDTH, HEIGHT, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bitmap); canvas.drawColor(Color.WHITE);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG); paint.setColor(Color.BLACK); paint.setTextSize(44);
        for(int index=0;index<lines.length;index++) canvas.drawText(lines[index],36,80+index*76,paint);
        return bitmap;
    }
    private static void fill(Image image, Bitmap bitmap) {
        int[] pixels = new int[WIDTH*HEIGHT]; bitmap.getPixels(pixels,0,WIDTH,0,0,WIDTH,HEIGHT);
        Image.Plane[] planes = image.getPlanes();
        for(int plane=0;plane<3;plane++) {
            int width = plane == 0 ? WIDTH : WIDTH/2, height = plane == 0 ? HEIGHT : HEIGHT/2;
            ByteBuffer bytes = planes[plane].getBuffer();
            int rowStride=planes[plane].getRowStride(), pixelStride=planes[plane].getPixelStride();
            for(int row=0;row<height;row++) for(int column=0;column<width;column++) {
                int value=plane == 0 ? 16+Color.red(pixels[row*WIDTH+column])*219/255 : 128;
                bytes.put(row*rowStride+column*pixelStride,(byte)value);
            }
        }
    }
    private static void createFixture(File file) throws Exception {
        MediaCodec codec = MediaCodec.createEncoderByType("video/avc");
        MediaMuxer muxer = null;
        Bitmap first=page("Pancakes","Ingredients","2 eggs","1 cup milk");
        Bitmap second=page("Instructions","Mix the ingredients.","Cook for 5 minutes.");
        boolean started=false, inputDone=false, outputDone=false;
        int queued=0, track=-1;
        try {
            MediaFormat format=MediaFormat.createVideoFormat("video/avc",WIDTH,HEIGHT);
            format.setInteger(MediaFormat.KEY_COLOR_FORMAT,MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Flexible);
            format.setInteger(MediaFormat.KEY_BIT_RATE,1000000); format.setInteger(MediaFormat.KEY_FRAME_RATE,1);
            format.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL,1);
            codec.configure(format,null,null,MediaCodec.CONFIGURE_FLAG_ENCODE); codec.start();
            muxer=new MediaMuxer(file.getAbsolutePath(),MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
            MediaCodec.BufferInfo info=new MediaCodec.BufferInfo(); long deadline=System.nanoTime()+30000000000L;
            while(!outputDone && System.nanoTime()<deadline) {
                if(!inputDone) {
                    int input=codec.dequeueInputBuffer(10000);
                    if(input>=0) {
                        if(queued<6) {
                            Image image=codec.getInputImage(input); assertNotNull(image);
                            fill(image,queued<3?first:second); image.close();
                            codec.queueInputBuffer(input,0,WIDTH*HEIGHT*3/2,queued*1000000L,0); queued++;
                        } else {
                            codec.queueInputBuffer(input,0,0,6000000L,MediaCodec.BUFFER_FLAG_END_OF_STREAM); inputDone=true;
                        }
                    }
                }
                int output=codec.dequeueOutputBuffer(info,10000);
                if(output==MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) { track=muxer.addTrack(codec.getOutputFormat()); muxer.start(); started=true; }
                else if(output>=0) {
                    if(info.size>0 && (info.flags & MediaCodec.BUFFER_FLAG_CODEC_CONFIG)==0) {
                        assertTrue(started); ByteBuffer bytes=codec.getOutputBuffer(output); assertNotNull(bytes);
                        bytes.position(info.offset); bytes.limit(info.offset+info.size); muxer.writeSampleData(track,bytes,info);
                    }
                    outputDone=(info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM)!=0;
                    codec.releaseOutputBuffer(output,false);
                }
            }
            assertTrue("Fixture encoding timed out",outputDone);
        } finally {
            first.recycle(); second.recycle();
            try { codec.stop(); } catch(Exception ignored) { } codec.release();
            if(muxer!=null) { if(started) try { muxer.stop(); } catch(Exception ignored) { } muxer.release(); }
        }
    }
}
