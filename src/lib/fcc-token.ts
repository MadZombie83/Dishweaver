import { LocalCookbook, native } from "./local-store";

export type SyncTokenRead = { status: "ok" | "missing" | "error" | "unavailable"; token?: string };

let browserToken: string | null = null;

/**
 * Stores the Family Command Center sync token outside WebView Web Storage.
 *
 * On Android, LocalCookbook uses SecureTokenStore: AES-256-GCM with a key held by
 * Android Keystore. A plain browser preview has no Keystore, so it keeps the token
 * in memory for the page session and never writes it to localStorage.
 */
export const syncTokenVault = {
  async read(): Promise<SyncTokenRead> {
    if (!native) return browserToken ? { status: "ok", token: browserToken } : { status: "missing" };
    try {
      const result = await LocalCookbook.getSyncToken();
      if (!result || typeof result.status !== "string") return { status: "unavailable" };
      if (result.status === "ok" && typeof result.token === "string" && result.token.length >= 20) {
        return { status: "ok", token: result.token };
      }
      if (result.status === "missing") return { status: "missing" };
      return { status: "error" };
    } catch {
      return { status: "unavailable" };
    }
  },
  async write(token: string): Promise<boolean> {
    if (!native) {
      browserToken = token;
      return true;
    }
    try {
      const result = await LocalCookbook.setSyncToken({ token });
      return result?.stored === true;
    } catch {
      return false;
    }
  },
  async clear(): Promise<void> {
    browserToken = null;
    if (!native) return;
    try {
      await LocalCookbook.clearSyncToken();
    } catch {
      // The orphaned token cannot be used without its server address and is cleared on the next launch.
    }
  },
};
