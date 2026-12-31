#include "speech_engine.hpp"
#include <jni.h>
#include <stdexcept>

extern "C" JNIEXPORT void JNICALL Java_app_reelcipe_cookbook_OfflineSpeechRuntime_begin(JNIEnv *, jclass) {
    dishweaver_speech::cancelled.store(false);
}
extern "C" JNIEXPORT void JNICALL Java_app_reelcipe_cookbook_OfflineSpeechRuntime_cancel(JNIEnv *, jclass) {
    dishweaver_speech::cancelled.store(true);
}
extern "C" JNIEXPORT jbyteArray JNICALL Java_app_reelcipe_cookbook_OfflineSpeechRuntime_transcribe(
        JNIEnv * env, jclass, jbyteArray file, jfloatArray samples) {
    try {
        auto n = env->GetArrayLength(samples), size = env->GetArrayLength(file);
        if (n < 4000 || n > 16000 * 120 || size < 1 || size > 4096) throw std::runtime_error("Unsupported speech input.");
        std::vector<float> pcm(n);
        struct Wipe { std::vector<float> & data; ~Wipe() { std::fill(data.begin(), data.end(), 0); } } wipe{pcm};
        env->GetFloatArrayRegion(samples, 0, n, pcm.data());
        std::string path(size, '\0');
        env->GetByteArrayRegion(file, 0, size, reinterpret_cast<jbyte *>(path.data()));
        if (env->ExceptionCheck()) return nullptr;
        auto result = dishweaver_speech::transcribe(path, pcm);
        jbyteArray out = env->NewByteArray(static_cast<jsize>(result.size()));
        if (out) env->SetByteArrayRegion(out, 0, result.size(), reinterpret_cast<const jbyte *>(result.data()));
        return out;
    } catch (const std::exception & e) {
        env->ThrowNew(env->FindClass("java/lang/IllegalStateException"), e.what()); return nullptr;
    }
}
