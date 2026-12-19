package app.reelcipe.cookbook;

import android.content.Context;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class CookbookDatabaseTest {
    private static final String NAME = "reelcipe-test.db";
    private static final String ID = "11111111-1111-4111-8111-111111111111";
    private Context context;
    private CookbookDatabase db;
    @Before public void setup() {
        context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        context.deleteDatabase(NAME); db = new CookbookDatabase(context, NAME);
    }
    @After public void cleanup() { db.close(); context.deleteDatabase(NAME); }
    private JSONObject recipe(String id, String title) throws Exception {
        return new JSONObject().put("id", id).put("title", title).put("ingredients", new JSONArray().put("1 egg"))
            .put("steps", new JSONArray().put("Cook the egg."))
            .put("servings", "1").put("time", "").put("sourceUrl", "").put("platform", "Text")
            .put("creator", "").put("image", "").put("sourceText", "")
            .put("createdAt", 1).put("updatedAt", 2);
    }
    @Test public void savesEditsReopensAndDeletes() throws Exception {
        db.save(recipe(ID, "Egg")); db.save(recipe(ID, "Edited egg"));
        db.close(); db = new CookbookDatabase(context, NAME);
        assertEquals(1, db.list().recipes.length());
        assertEquals("Edited egg", db.list().recipes.getJSONObject(0).getString("title"));
        assertEquals("", db.list().recipes.getJSONObject(0).getString("image"));
        db.remove(ID); assertEquals(0, db.list().recipes.length());
    }
    @Test public void restoreKeepsCurrentRecipesAndRejectsEntireMalformedBackup() throws Exception {
        db.save(recipe(ID, "Current egg"));
        assertEquals(1, db.restore(new JSONArray().put(recipe(ID, "Old egg")).put(recipe("22222222-2222-4222-8222-222222222222", "New egg"))));
        JSONArray current = db.list().recipes;
        for (int i = 0; i < current.length(); i++) if (ID.equals(current.getJSONObject(i).getString("id"))) assertEquals("Current egg", current.getJSONObject(i).getString("title"));
        JSONArray invalid = new JSONArray().put(recipe("33333333-3333-4333-8333-333333333333", "Never saved"))
            .put(recipe("44444444-4444-4444-8444-444444444444", "Bad egg").put("ingredients", new JSONArray()));
        try { db.restore(invalid); fail("Accepted invalid backup"); } catch (org.json.JSONException expected) {}
        assertEquals(2, db.list().recipes.length());
    }
    @Test public void rejectsDuplicateIdsAndUnsafeRecipeSources() throws Exception {
        try { db.restore(new JSONArray().put(recipe(ID,"Egg")).put(recipe(ID,"Other egg"))); fail("Accepted duplicate IDs"); } catch (org.json.JSONException expected) {}
        try { db.save(recipe(ID,"Egg").put("sourceUrl","javascript:alert(1)")); fail("Accepted unsafe source"); } catch (org.json.JSONException expected) {}
        assertEquals(0, db.list().recipes.length());
    }
    @Test public void partialAudioWarningsSurviveReopenAndRestore() throws Exception {
        JSONObject value = recipe(ID, "Partial egg").put("extractionStatus", "partial")
            .put("extractionWarnings", new JSONArray().put("Some audio was not read."));
        db.save(value); db.close(); db = new CookbookDatabase(context, NAME);
        JSONObject saved = db.list().recipes.getJSONObject(0);
        assertEquals("partial", saved.getString("extractionStatus"));
        assertEquals("Some audio was not read.", saved.getJSONArray("extractionWarnings").getString(0));
        db.remove(ID);
        assertEquals(1, db.restore(new JSONArray().put(saved)));
        assertEquals("partial", db.list().recipes.getJSONObject(0).getString("extractionStatus"));
        try { db.save(recipe("22222222-2222-4222-8222-222222222222", "Invalid warning").put("extractionWarnings", new JSONArray())); fail("Accepted an empty warning list"); }
        catch (org.json.JSONException expected) { }
        assertEquals(1, db.list().recipes.length());
    }

    @Test public void upgradeFromVersionOneRetainsCookbookAndCreatesJournal() throws Exception {
        db.close(); context.deleteDatabase(NAME);
        android.database.sqlite.SQLiteDatabase old = context.openOrCreateDatabase(NAME, 0, null);
        old.execSQL("CREATE TABLE recipes (id TEXT PRIMARY KEY NOT NULL, updated_at INTEGER NOT NULL, recipe TEXT NOT NULL)");
        old.execSQL("INSERT INTO recipes VALUES (?, ?, ?)", new Object[] { ID, 2, recipe(ID, "Before upgrade").toString() });
        old.setVersion(1); old.close(); db = new CookbookDatabase(context, NAME);
        assertEquals("Before upgrade", db.list().recipes.getJSONObject(0).getString("title"));
        assertEquals(0, db.changes().length());
        db.save(recipe(ID, "After upgrade"), true, false);
        assertEquals(1, db.changes().length());
    }
    @Test public void recipeAndJournalRollBackTogetherOnWriteFailure() throws Exception {
        db.save(recipe(ID, "Original"));
        db.getWritableDatabase().execSQL("CREATE TRIGGER fail_journal BEFORE INSERT ON recipe_changes BEGIN SELECT RAISE(ABORT, 'journal full'); END");
        try { db.save(recipe(ID, "Should roll back"), true, false); fail("Accepted broken journal write"); } catch (android.database.sqlite.SQLiteException expected) { }
        assertEquals("Original", db.list().recipes.getJSONObject(0).getString("title"));
        try { db.remove(ID, true, false); fail("Accepted broken tombstone write"); } catch (android.database.sqlite.SQLiteException expected) { }
        assertEquals(1, db.list().recipes.length());
        assertEquals(0, db.changes().length());
    }
    @Test public void journalReceiptsDoNotDeleteNewerEditsAndGuardRemoteWrites() throws Exception {
        db.save(recipe(ID, "First"), true, false);
        JSONObject first = db.changes().getJSONObject(0);
        assertFalse(first.has("recipe"));
        assertNull(db.save(recipe(ID, "Remote overwrite"), false, true));
        assertFalse(db.remove(ID, false, true));
        db.save(recipe(ID, "Newer"), true, false);
        db.acknowledgeChanges(new JSONArray().put(first));
        assertEquals(1, db.changes().length());
        assertEquals("Newer", db.changes(new JSONArray().put(ID)).getJSONObject(0).getJSONObject("recipe").getString("title"));
        db.acknowledgeChanges(db.changes());
        assertEquals(0, db.changes().length());
        assertNotNull(db.save(recipe(ID, "Accepted remote"), false, true));
    }
}
