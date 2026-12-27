package app.reelcipe.cookbook;

/** No network or microphone access: this bridge reads a verified private model and UTF-8 text. */
final class QwenRuntime {
    private static final boolean loaded;
    static {
        boolean ready;
        try { System.loadLibrary("dishweaver_qwen"); ready = true; }
        catch (UnsatisfiedLinkError | SecurityException e) { ready = false; }
        loaded = ready;
    }
    static boolean supported() { return loaded; }
    static native void begin();
    static native void cancel();
    static native byte[] generate(byte[] path, byte[] prompt, int maxTokens);
}
