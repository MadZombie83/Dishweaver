package app.reelcipe.cookbook;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

public final class CookbookDatabase extends SQLiteOpenHelper {
    public CookbookDatabase(Context context) { this(context, "reelcipe.db"); }
    CookbookDatabase(Context context, String name) { super(context, name, null, 2); }
    @Override public void onCreate(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE recipes (id TEXT PRIMARY KEY NOT NULL, updated_at INTEGER NOT NULL, recipe TEXT NOT NULL)");
        db.execSQL("CREATE INDEX recipes_updated ON recipes(updated_at DESC)");
        createJournal(db);
    }
    @Override public void onUpgrade(SQLiteDatabase db, int oldVersion, int newVersion) {
        if (oldVersion == 1 && newVersion == 2) { createJournal(db); return; }
        throw new IllegalStateException("Unsupported cookbook version");
    }
    private static void createJournal(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE recipe_changes (id TEXT PRIMARY KEY NOT NULL, revision TEXT NOT NULL, changed_at INTEGER NOT NULL, deleted INTEGER NOT NULL, title TEXT, recipe TEXT)");
    }
    private static void journal(SQLiteDatabase db, String id, JSONObject recipe) {
        ContentValues row = new ContentValues();
        row.put("id", id); row.put("revision", java.util.UUID.randomUUID().toString());
        row.put("changed_at", System.currentTimeMillis()); row.put("deleted", recipe == null ? 1 : 0);
        row.put("title", recipe == null ? "" : recipe.optString("title", ""));
        if (recipe == null) row.putNull("recipe"); else row.put("recipe", recipe.toString());
        if (db.insertWithOnConflict("recipe_changes", null, row, SQLiteDatabase.CONFLICT_REPLACE) == -1) throw new IllegalStateException("Change journal write failed");
    }
    private static boolean pending(SQLiteDatabase db, String id) {
        try (Cursor cursor = db.rawQuery("SELECT 1 FROM recipe_changes WHERE id = ?", new String[] { id })) { return cursor.moveToFirst(); }
    }
    public synchronized JSONArray changes() throws JSONException { return changes(null); }
    public synchronized JSONArray changes(JSONArray ids) throws JSONException {
        JSONArray result = new JSONArray();
        java.util.Set<String> requested = new java.util.HashSet<>();
        if (ids != null) {
            if (ids.length() > 100) throw new JSONException("Too many snapshots");
            for (int i = 0; i < ids.length(); i++) requested.add(ids.getString(i));
        }
        String columns = ids == null ? "id, revision, changed_at, deleted, title" : "id, revision, changed_at, deleted, title, recipe";
        if (ids != null && requested.isEmpty()) return result;
        String query = "SELECT " + columns + " FROM recipe_changes";
        String[] args = null;
        if (ids != null) {
            args = requested.toArray(new String[0]);
            query += " WHERE id IN (" + String.join(",", java.util.Collections.nCopies(args.length, "?")) + ")";
        }
        try (Cursor cursor = getReadableDatabase().rawQuery(query, args)) {
            while (cursor.moveToNext()) {
                if (ids != null && !requested.contains(cursor.getString(0))) continue;
                JSONObject row = new JSONObject().put("id", cursor.getString(0)).put("revision", cursor.getString(1))
                    .put("at", cursor.getLong(2)).put("deleted", cursor.getInt(3) != 0).put("title", cursor.getString(4));
                if (ids != null && !cursor.isNull(5)) row.put("recipe", new JSONObject(cursor.getString(5)));
                result.put(row);
            }
        }
        return result;
    }
    public synchronized void trackChanges(JSONArray ids) throws JSONException {
        if (ids.length() > 2000) throw new JSONException("Too many changes");
        SQLiteDatabase db = getWritableDatabase(); db.beginTransaction();
        try {
            for (int i = 0; i < ids.length(); i++) {
                String id = ids.getString(i);
                if (!id.matches("[0-9a-fA-F-]{36}")) throw new JSONException("Invalid recipe ID");
                if (pending(db, id)) continue;
                JSONObject recipe = null;
                try (Cursor cursor = db.rawQuery("SELECT recipe FROM recipes WHERE id = ?", new String[] { id })) {
                    if (cursor.moveToFirst()) recipe = validate(new JSONObject(cursor.getString(0)));
                }
                journal(db, id, recipe);
            }
            db.setTransactionSuccessful();
        } finally { db.endTransaction(); }
    }
    public synchronized void acknowledgeChanges(JSONArray receipts) throws JSONException {
        SQLiteDatabase db = getWritableDatabase(); db.beginTransaction();
        try {
            for (int i = 0; i < receipts.length(); i++) {
                JSONObject receipt = receipts.getJSONObject(i);
                db.delete("recipe_changes", "id = ? AND revision = ?", new String[] { receipt.getString("id"), receipt.getString("revision") });
            }
            db.setTransactionSuccessful();
        } finally { db.endTransaction(); }
    }
    public static final class Library {
        public final JSONArray recipes;
        public final int skipped;
        Library(JSONArray recipes, int skipped) { this.recipes = recipes; this.skipped = skipped; }
    }
    public synchronized Library list() throws JSONException {
        JSONArray recipes = new JSONArray();
        int skipped = 0;
        try (Cursor cursor = getReadableDatabase().rawQuery("SELECT recipe FROM recipes ORDER BY updated_at DESC", null)) {
            while (cursor.moveToNext()) {
                // One unreadable row must not hide the rest of the cookbook.
                try { recipes.put(new JSONObject(cursor.getString(0))); } catch (JSONException unreadable) { skipped++; }
            }
        }
        return new Library(recipes, skipped);
    }
    public static JSONObject validate(JSONObject input) throws JSONException {
        JSONObject recipe = new JSONObject(input.toString());
        if (recipe.toString().length() > 400000) throw new JSONException("Recipe is too large");
        String id = string(recipe, "id", 80, true);
        if (!id.matches("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}")) throw new JSONException("Invalid ID");
        string(recipe, "title", 180, true);
        lines(recipe, "ingredients", 80, 600); lines(recipe, "steps", 60, 2500);
        string(recipe, "servings", 60, false); string(recipe, "time", 80, false);
        String sourceUrl = string(recipe, "sourceUrl", 2000, false);
        if (!sourceUrl.isEmpty()) {
            try { SourceUrls.checked(sourceUrl); }
            catch (Exception e) { throw new JSONException("Invalid source URL"); }
        }
        string(recipe, "creator", 180, false);
        string(recipe, "sourceText", 24000, false);
        // Optional cookbook fields: absent in recipes and backups written before 0.1.16.
        Object favourite = optional(recipe, "favourite");
        if (favourite != null && !(favourite instanceof Boolean)) throw new JSONException("Invalid favourite");
        Object rating = optional(recipe, "rating");
        if (rating != null && (!(rating instanceof Number) || ((Number) rating).doubleValue() != ((Number) rating).intValue() || ((Number) rating).intValue() < 0 || ((Number) rating).intValue() > 5)) throw new JSONException("Invalid rating");
        Object cookCount = optional(recipe, "cookCount");
        if (cookCount != null && (!(cookCount instanceof Number) || ((Number) cookCount).doubleValue() != ((Number) cookCount).longValue() || ((Number) cookCount).longValue() < 0 || ((Number) cookCount).longValue() > 100000)) throw new JSONException("Invalid cook count");
        Object lastCooked = optional(recipe, "lastCooked");
        if (lastCooked != null && (!(lastCooked instanceof Number) || ((Number) lastCooked).longValue() < 0)) throw new JSONException("Invalid cook date");
        if (optional(recipe, "notes") != null) string(recipe, "notes", 4000, false);
        if (optional(recipe, "extractionStatus") != null && !"partial".equals(recipe.getString("extractionStatus"))) throw new JSONException("Invalid extraction status");
        if (optional(recipe, "extractionWarnings") != null) lines(recipe, "extractionWarnings", 12, 2000);
        String platform = string(recipe, "platform", 80, true);
        if (!platform.matches("Instagram|TikTok|Facebook|Text|(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\\.)+[a-z]{2,24}")) throw new JSONException("Invalid platform");
        for (String key : new String[] {"createdAt", "updatedAt"}) {
            Object value = recipe.get(key);
            if (!(value instanceof Number) || ((Number) value).doubleValue() < 0 || ((Number) value).doubleValue() != ((Number) value).longValue()) throw new JSONException("Invalid timestamp");
        }
        recipe.put("image", cover(recipe.opt("image")));
        return recipe;
    }
    /** A cover is a small JPEG kept on this phone; a post's own image address expires, so it is never stored. */
    private static String cover(Object raw) throws JSONException {
        if (raw == null || "".equals(raw)) return "";
        if (!(raw instanceof String)) throw new JSONException("Invalid cover photo");
        String value = (String) raw;
        if (!value.startsWith("data:image/jpeg;base64,") || value.length() > 160000) throw new JSONException("Invalid cover photo");
        for (int i = 23; i < value.length(); i++) {
            char c = value.charAt(i);
            if (!(c >= 'A' && c <= 'Z' || c >= 'a' && c <= 'z' || c >= '0' && c <= '9' || c == '+' || c == '/' || c == '=')) throw new JSONException("Invalid cover photo");
        }
        return value;
    }
    /** A field an older recipe never wrote; an explicit null is dropped rather than stored. */
    private static Object optional(JSONObject recipe, String key) {
        Object value = recipe.opt(key);
        if (value == JSONObject.NULL) { recipe.remove(key); return null; }
        return value;
    }
    private static String string(JSONObject object, String key, int max, boolean required) throws JSONException {
        Object raw = object.get(key);
        if (!(raw instanceof String)) throw new JSONException("Invalid string");
        String value = (String) raw;
        if (value.length() > max || (required && value.trim().isEmpty())) throw new JSONException("Invalid string length");
        return value;
    }
    private static void lines(JSONObject recipe, String key, int maxCount, int maxLength) throws JSONException {
        JSONArray values = recipe.getJSONArray(key);
        if (values.length() < 1 || values.length() > maxCount) throw new JSONException("Invalid recipe lines");
        for (int i = 0; i < values.length(); i++) {
            Object raw = values.get(i);
            if (!(raw instanceof String) || ((String) raw).trim().isEmpty() || ((String) raw).length() > maxLength) throw new JSONException("Invalid recipe line");
        }
    }
    private static ContentValues values(JSONObject recipe) throws JSONException {
        ContentValues values = new ContentValues();
        values.put("id", recipe.getString("id")); values.put("updated_at", recipe.getLong("updatedAt")); values.put("recipe", recipe.toString());
        return values;
    }
    public synchronized JSONObject save(JSONObject input) throws JSONException { return save(input, false, false); }
    public synchronized JSONObject save(JSONObject input, boolean trackSync, boolean guardPending) throws JSONException {
        JSONObject recipe = validate(input);
        SQLiteDatabase db = getWritableDatabase(); db.beginTransaction();
        try {
            if (guardPending && pending(db, recipe.getString("id"))) { db.setTransactionSuccessful(); return null; }
            long result = db.insertWithOnConflict("recipes", null, values(recipe), SQLiteDatabase.CONFLICT_REPLACE);
            if (result == -1) throw new IllegalStateException("Recipe write failed");
            if (trackSync) journal(db, recipe.getString("id"), recipe);
            db.setTransactionSuccessful(); return recipe;
        } finally { db.endTransaction(); }
    }
    public synchronized void remove(String id) { remove(id, false, false); }
    public synchronized boolean remove(String id, boolean trackSync, boolean guardPending) {
        SQLiteDatabase db = getWritableDatabase(); db.beginTransaction();
        try {
            if (guardPending && pending(db, id)) { db.setTransactionSuccessful(); return false; }
            db.delete("recipes", "id = ?", new String[] { id });
            if (trackSync) journal(db, id, null);
            db.setTransactionSuccessful(); return true;
        } finally { db.endTransaction(); }
    }
    public synchronized int removeUnreadable(java.util.List<String> ids) {
        SQLiteDatabase db = getWritableDatabase();
        int deleted = 0;
        for (String id : ids) if (id != null && !id.isEmpty()) deleted += db.delete("recipes", "id = ?", new String[] {id});
        // A row whose JSON cannot be parsed is never handed to the app, so it can only be cleared here.
        java.util.List<String> broken = new java.util.ArrayList<>();
        try (Cursor cursor = db.rawQuery("SELECT id, recipe FROM recipes", null)) {
            while (cursor.moveToNext()) {
                try { new JSONObject(cursor.getString(1)); }
                catch (JSONException unreadable) { broken.add(cursor.getString(0)); }
            }
        }
        for (String id : broken) deleted += db.delete("recipes", "id = ?", new String[] {id});
        return deleted;
    }
    public synchronized int restore(JSONArray inputs) throws JSONException { return restore(inputs, false); }
    public synchronized int restore(JSONArray inputs, boolean trackSync) throws JSONException {
        if (inputs.length() > 2000) throw new JSONException("Backup is too large");
        JSONArray validated = new JSONArray(); java.util.HashSet<String> ids = new java.util.HashSet<>();
        for (int i = 0; i < inputs.length(); i++) {
            JSONObject recipe = validate(inputs.getJSONObject(i));
            if (!ids.add(recipe.getString("id"))) throw new JSONException("Duplicate ID");
            validated.put(recipe);
        }
        SQLiteDatabase db = getWritableDatabase(); int count = 0;
        db.beginTransaction();
        try {
            for (int i = 0; i < validated.length(); i++) {
                JSONObject recipe = validated.getJSONObject(i);
                if (db.insertWithOnConflict("recipes", null, values(recipe), SQLiteDatabase.CONFLICT_IGNORE) != -1) {
                    if (trackSync) journal(db, recipe.getString("id"), recipe);
                    count++;
                }
            }
            db.setTransactionSuccessful();
        } finally { db.endTransaction(); }
        return count;
    }
}
