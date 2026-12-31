package app.reelcipe.cookbook;

/** Local PCM only; no recognizer service, Python, network or Android speech SDK. */
final class OfflineSpeechRuntime {
    private static final boolean loaded;
    static {
        boolean ok;
        try { System.loadLibrary("dishweaver_speech"); ok = true; }
        catch (UnsatisfiedLinkError | SecurityException e) { ok = false; }
        loaded = ok;
    }
    static boolean supported() { return loaded; }
    static native void begin();
    static native void cancel();
    static native byte[] transcribe(byte[] path, float[] samples);
}
