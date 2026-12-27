package app.reelcipe.cookbook;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import java.security.GeneralSecurityException;
import java.util.Base64;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import org.junit.Test;

public class SecureTokenStoreTest {
    private static SecretKey key() throws Exception {
        KeyGenerator generator = KeyGenerator.getInstance("AES");
        generator.init(256);
        return generator.generateKey();
    }

    @Test public void encryptsAndDecryptsWithoutWritingTheTokenInPlaintext() throws Exception {
        SecretKey key = key();
        String token = "rOuF_m0HgEYs_dh0bvBHQk5xw4zI9c7ocmu6EQ8U4y8";
        String blob = SecureTokenStore.encrypt(key, token);
        assertTrue(blob.contains("."));
        assertTrue(!blob.contains(token));
        assertEquals(token, SecureTokenStore.decrypt(key, blob));
    }

    @Test public void usesAFreshIvEachTime() throws Exception {
        SecretKey key = key();
        String first = SecureTokenStore.encrypt(key, "same-token-value");
        String second = SecureTokenStore.encrypt(key, "same-token-value");
        assertNotEquals(first, second);
        assertEquals("same-token-value", SecureTokenStore.decrypt(key, second));
    }

    @Test public void rejectsTamperedOrMalformedCiphertext() throws Exception {
        SecretKey key = key();
        String blob = SecureTokenStore.encrypt(key, "a".repeat(43));
        byte[] encrypted = Base64.getDecoder().decode(blob.substring(blob.indexOf('.') + 1));
        encrypted[encrypted.length - 1] ^= 1;
        String tampered = blob.substring(0, blob.indexOf('.') + 1) + Base64.getEncoder().withoutPadding().encodeToString(encrypted);
        assertThrows(GeneralSecurityException.class, () -> SecureTokenStore.decrypt(key, tampered));
        assertThrows(GeneralSecurityException.class, () -> SecureTokenStore.decrypt(key, "not-a-blob"));
        assertThrows(GeneralSecurityException.class, () -> SecureTokenStore.decrypt(key, "a.b.c"));
        assertThrows(GeneralSecurityException.class, () -> SecureTokenStore.decrypt(key(), blob));
    }
}
