package app.reelcipe.cookbook;

import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.json.*;
import java.io.File;
import java.nio.charset.StandardCharsets;
import static org.junit.Assert.*;
import static org.junit.Assume.assumeTrue;

/** Opt-in real inference: supply verified weights to external files/qwen-test.gguf on an isolated test device. */
@RunWith(AndroidJUnit4.class)
public class QwenInferenceTest {
    @Test public void officialDownloadResumesAndVerifies() throws Exception {
        android.content.Context context=InstrumentationRegistry.getInstrumentation().getTargetContext();
        File fixture=new File(context.getExternalFilesDir(null),"qwen-test.gguf");
        assumeTrue("Provide the pinned weights on an isolated test device",fixture.isFile());
        File root=new File(context.getNoBackupFilesDir(),"qwen-download-test");
        assertTrue(root.isDirectory() || root.mkdirs());
        QwenModelStore store=new QwenModelStore(root);
        try {
            // Seed an incomplete real file: the final MiB must come through production HTTPS/Range.
            java.nio.file.Files.copy(fixture.toPath(),store.partial.toPath(),java.nio.file.StandardCopyOption.REPLACE_EXISTING);
            try(java.io.RandomAccessFile partial=new java.io.RandomAccessFile(store.partial,"rw")) { partial.setLength(QwenModelStore.SIZE-1048576); }
            assertFalse(store.ready());
            java.util.Set<String> phases=new java.util.HashSet<>();
            store.download(()->false,(bytes,phase)->phases.add(phase));
            assertTrue(store.ready()); assertEquals(QwenModelStore.SIZE,store.model.length());
            assertTrue(phases.contains("downloading")); assertTrue(phases.contains("verifying")); assertTrue(phases.contains("ready"));
            store.model.setLastModified(store.model.lastModified()+2000);
            assertFalse("A modified file must lose ready status",store.ready());
            phases.clear(); store.download(()->false,(bytes,phase)->phases.add(phase));
            assertTrue(store.ready()); assertFalse("An existing intact file should be reverified without download",phases.contains("downloading"));
            android.util.Log.i("DishweaverQwenTest","Official HTTPS resume, checksum, ready state and changed-file invalidation passed");
        } finally { store.remove(); java.nio.file.Files.deleteIfExists(root.toPath()); }
    }
    @Test public void realSourceOnlyRecipeAndCancellation() throws Exception {
        File model = new File(InstrumentationRegistry.getInstrumentation().getTargetContext().getExternalFilesDir(null),"qwen-test.gguf");
        assumeTrue("Provide the official model to run real inference", model.isFile());
        assertEquals(QwenModelStore.SIZE,model.length());
        assertEquals(QwenModelStore.SHA256,QwenModelStore.digest(model,()->false));
        assertTrue(QwenRuntime.supported());
        String source="Egg toast\nIngredients\n1 egg\n1 slice bread\nInstructions\nCook the egg for 2 minutes.\nPut the egg on the bread.";
        QwenRuntime.begin();
        long started=System.nanoTime();
        String output=new String(QwenRuntime.generate(model.getAbsolutePath().getBytes(StandardCharsets.UTF_8),RecipeAiPrompts.recipe(source, "").getBytes(StandardCharsets.UTF_8),1800),StandardCharsets.UTF_8).trim();
        if(output.startsWith("```json\n") && output.endsWith("```")) output=output.substring(8,output.length()-3).trim();
        JSONObject data=new JSONObject(output);
        assertEquals("Egg toast",data.getString("title"));
        assertEquals("2 minutes",data.getString("time"));
        assertEquals(2,data.getJSONArray("ingredients").length());
        assertEquals(2,data.getJSONArray("steps").length());
        for(String key:new String[]{"title","servings","time","ingredients","steps"}) {
            Object value=data.get(key); if(value instanceof JSONArray) { for(int i=0;i<((JSONArray)value).length();i++) assertTrue(source.contains(((JSONArray)value).getString(i))); }
            else assertTrue(source.contains((String)value));
        }
        android.util.Log.i("DishweaverQwenTest","Real recipe passed in "+((System.nanoTime()-started)/1000000)+" ms; "+output);
        QwenRuntime.begin(); QwenRuntime.cancel();
        try { QwenRuntime.generate(model.getAbsolutePath().getBytes(StandardCharsets.UTF_8),"test".getBytes(StandardCharsets.UTF_8),10); fail("Cancelled inference ran"); }
        catch(IllegalStateException expected) { assertTrue(expected.getMessage().contains("interrupted")); }
        QwenRuntime.begin();
        java.util.concurrent.atomic.AtomicReference<Throwable> failure=new java.util.concurrent.atomic.AtomicReference<>();
        Thread request=new Thread(()->{
            try { QwenRuntime.generate(model.getAbsolutePath().getBytes(StandardCharsets.UTF_8),RecipeAiPrompts.recipe(source, "").getBytes(StandardCharsets.UTF_8),1800); }
            catch(Throwable error) { failure.set(error); }
        });
        request.start(); Thread.sleep(100); QwenRuntime.cancel(); request.join(20000);
        assertFalse("Cancellation must stop a running request",request.isAlive());
        assertNotNull(failure.get()); assertTrue(failure.get().getMessage().contains("interrupted"));
    }
}
