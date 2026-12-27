package app.reelcipe.cookbook;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.Key;
import java.security.KeyStore;
import java.util.Base64;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Keystore-backed storage for bearer tokens the app must keep between launches.
 *
 * Each token is encrypted with an AES-256-GCM key that never leaves Android Keystore.
 * Only the ciphertext, IV and authentication tag are kept in app-private preferences.
 * A missing, corrupted or unreadable value is removed and reported as an error so the
 * caller can ask the user to pair or sign in again without touching the cookbook.
 */
final class SecureTokenStore {
    static final String SLOT_FCC_SYNC = "fcc_sync_token";
    static final String SLOT_FCC_SESSION = "fcc_session_token";
    private static final String PREFS = "dishweaver_secure";
    private static final String KEYSTORE = "AndroidKeyStore";
    private static final String KEY_ALIAS = "dishweaver-token-key-v1";
    private static final String TRANSFORMATION = "AES/GCM/NoPadding";
    private static final int GCM_TAG_BITS = 128;
    private static final int IV_BYTES = 12;
    private static final int MAX_TOKEN_LENGTH = 512;

    private SecureTokenStore() {}

    /** Returns the stored token, null when none is stored, or throws when it cannot be read. */
    static synchronized String load(Context context, String slot) throws Exception {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String key = preferenceKey(slot);
        String blob = prefs.getString(key, "");
        if (blob == null || blob.isEmpty()) return null;
        try {
            return decrypt(key(), blob);
        } catch (Exception error) {
            // A restored backup or reset Keystore key can make old ciphertext unreadable.
            // Remove it so the app can ask for pairing again instead of failing forever.
            prefs.edit().remove(key).commit();
            throw error;
        }
    }

    static synchronized void save(Context context, String slot, String value) throws Exception {
        if (value == null || value.isEmpty() || value.length() > MAX_TOKEN_LENGTH) {
            throw new IllegalArgumentException("The token is empty or too long.");
        }
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String blob = encrypt(key(), value);
        if (!prefs.edit().putString(preferenceKey(slot), blob).commit()) {
            throw new IllegalStateException("The encrypted token could not be stored.");
        }
    }

    static synchronized void clear(Context context, String slot) {
        try {
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove(preferenceKey(slot)).commit();
        } catch (Exception ignored) {
            // Removing an unreadable token can fail only if storage itself is unavailable.
        }
    }

    private static String preferenceKey(String slot) {
        if (slot == null || !slot.matches("[a-z0-9_]{1,40}")) throw new IllegalArgumentException("Invalid token slot.");
        return "token_" + slot + "_v1";
    }

    private static SecretKey key() throws Exception {
        KeyStore keyStore = KeyStore.getInstance(KEYSTORE);
        keyStore.load(null);
        Key existing = keyStore.getKey(KEY_ALIAS, null);
        if (existing instanceof SecretKey) return (SecretKey) existing;
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE);
        generator.init(new KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .setRandomizedEncryptionRequired(true)
            .build());
        return generator.generateKey();
    }

    /** Format: base64url(IV) + "." + base64url(ciphertext and tag). */
    static String encrypt(SecretKey key, String value) throws GeneralSecurityException {
        Cipher cipher = Cipher.getInstance(TRANSFORMATION);
        cipher.init(Cipher.ENCRYPT_MODE, key);
        byte[] iv = cipher.getIV();
        if (iv == null || iv.length != IV_BYTES) throw new GeneralSecurityException("Unexpected IV length.");
        byte[] encrypted = cipher.doFinal(value.getBytes(StandardCharsets.UTF_8));
        Base64.Encoder encoder = Base64.getEncoder().withoutPadding();
        return encoder.encodeToString(iv) + "." + encoder.encodeToString(encrypted);
    }

    static String decrypt(Key key, String blob) throws GeneralSecurityException {
        int dot = blob == null ? -1 : blob.indexOf('.');
        if (dot <= 0 || dot == blob.length() - 1 || blob.indexOf('.', dot + 1) >= 0) {
            throw new GeneralSecurityException("Malformed token.");
        }
        try {
            byte[] iv = Base64.getDecoder().decode(blob.substring(0, dot));
            byte[] encrypted = Base64.getDecoder().decode(blob.substring(dot + 1));
            if (iv.length != IV_BYTES) throw new GeneralSecurityException("Malformed IV.");
            Cipher cipher = Cipher.getInstance(TRANSFORMATION);
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(GCM_TAG_BITS, iv));
            return new String(cipher.doFinal(encrypted), StandardCharsets.UTF_8);
        } catch (IllegalArgumentException error) {
            throw new GeneralSecurityException("Malformed token.", error);
        }
    }
}
