#include <jni.h>
#include <android/log.h>
#include <algorithm>
#include <atomic>
#include <chrono>
#include <memory>
#include <mutex>
#include <stdexcept>
#include <string>
#include <vector>
#include "llama.h"

namespace {
std::atomic<bool> cancelled{false};
std::mutex inference;
std::once_flag backend;
using Clock = std::chrono::steady_clock;
struct Deadline { Clock::time_point end; };
bool abort_generation(void * data) {
    return cancelled.load() || Clock::now() > static_cast<Deadline *>(data)->end;
}
// JNI modified UTF-8 cannot carry arbitrary recipe text. Transfer actual UTF-8 bytes.
std::string bytes(JNIEnv * env, jbyteArray value) {
    const jsize size = env->GetArrayLength(value);
    std::string result(size, '\0');
    env->GetByteArrayRegion(value, 0, size, reinterpret_cast<jbyte *>(result.data()));
    return result;
}
}

extern "C" JNIEXPORT void JNICALL
Java_app_reelcipe_cookbook_QwenRuntime_begin(JNIEnv *, jclass) { cancelled.store(false); }
extern "C" JNIEXPORT void JNICALL
Java_app_reelcipe_cookbook_QwenRuntime_cancel(JNIEnv *, jclass) { cancelled.store(true); }

extern "C" JNIEXPORT jbyteArray JNICALL
Java_app_reelcipe_cookbook_QwenRuntime_generate(JNIEnv * env, jclass, jbyteArray file,
        jbyteArray instruction, jint max_tokens) {
    std::unique_lock<std::mutex> lock(inference, std::try_to_lock);
    try {
        if (!lock.owns_lock()) throw std::runtime_error("Qwen is already busy.");
        Deadline deadline{Clock::now() + std::chrono::seconds(180)};
        auto check = [&]() {
            if (abort_generation(&deadline)) throw std::runtime_error(cancelled.load()
                ? "Qwen was interrupted. Keep Dishweaver open and try again."
                : "Qwen took too long. The original recipe text has been kept.");
        };
        check();
        std::call_once(backend, [] { llama_backend_init(); });
        __android_log_print(ANDROID_LOG_INFO, "DishweaverQwen", "Loading local model");
        llama_model_params mp = llama_model_default_params();
        mp.n_gpu_layers = 0;
        mp.progress_callback = [](float, void * data) { return !abort_generation(data); };
        mp.progress_callback_user_data = &deadline;
        const std::string path = bytes(env, file);
        std::unique_ptr<llama_model, decltype(&llama_model_free)> model(
            llama_model_load_from_file(path.c_str(), mp), llama_model_free);
        check();
        if (!model) throw std::runtime_error("Qwen couldn't load. Free some phone memory and try again.");
        const llama_vocab * vocab = llama_model_get_vocab(model.get());
        const std::string user = bytes(env, instruction);
        llama_chat_message messages[] = {
            {"system", "You extract source text into JSON. Return only the requested JSON. Never invent facts."},
            {"user", user.c_str()}
        };
        int size = llama_chat_apply_template("chatml", messages, 2, true, nullptr, 0);
        if (size <= 0 || size > 100000) throw std::runtime_error("Qwen couldn't format this recipe.");
        std::vector<char> prompt(size + 1);
        size = llama_chat_apply_template("chatml", messages, 2, true, prompt.data(), prompt.size());
        int count = llama_tokenize(vocab, prompt.data(), size, nullptr, 0, true, true);
        if (count >= 0) throw std::runtime_error("Qwen couldn't read this recipe.");
        std::vector<llama_token> tokens(-count);
        count = llama_tokenize(vocab, prompt.data(), size, tokens.data(), tokens.size(), true, true);
        if (count <= 0 || count + max_tokens > 8192 || max_tokens < 1 || max_tokens > 1800)
            throw std::runtime_error("This recipe is too long for Qwen. The original text has been kept.");
        llama_context_params cp = llama_context_default_params();
        cp.n_ctx = 8192;
        cp.n_batch = 256;
        cp.n_ubatch = 128;
        cp.n_threads = cp.n_threads_batch = 4;
        cp.abort_callback = abort_generation;
        cp.abort_callback_data = &deadline;
        __android_log_print(ANDROID_LOG_INFO, "DishweaverQwen", "Creating local context");
        std::unique_ptr<llama_context, decltype(&llama_free)> ctx(llama_init_from_model(model.get(), cp), llama_free);
        if (!ctx) throw std::runtime_error("Qwen couldn't allocate enough memory. Close other apps and retry.");
        check();
        __android_log_print(ANDROID_LOG_INFO, "DishweaverQwen", "Reading source tokens");
        for (int offset = 0; offset < count; offset += 256) {
            check();
            auto batch = llama_batch_get_one(tokens.data() + offset, std::min(256, count - offset));
            if (llama_decode(ctx.get(), batch) != 0) { check(); throw std::runtime_error("Qwen couldn't read the complete recipe."); }
        }
        std::unique_ptr<llama_sampler, decltype(&llama_sampler_free)> sampler(llama_sampler_init_greedy(), llama_sampler_free);
        std::string output;
        __android_log_print(ANDROID_LOG_INFO, "DishweaverQwen", "Generating local result");
        for (int i = 0; i < max_tokens; ++i) {
            check();
            llama_token token = llama_sampler_sample(sampler.get(), ctx.get(), -1);
            if (llama_vocab_is_eog(vocab, token)) {
                jbyteArray result = env->NewByteArray(output.size());
                env->SetByteArrayRegion(result, 0, output.size(), reinterpret_cast<const jbyte *>(output.data()));
                return result;
            }
            char piece[512];
            int length = llama_token_to_piece(vocab, token, piece, sizeof(piece), 0, true);
            if (length < 0 || output.size() + length > 24000) throw std::runtime_error("Qwen returned too much text. The original has been kept.");
            output.append(piece, length);
            auto batch = llama_batch_get_one(&token, 1);
            if (llama_decode(ctx.get(), batch) != 0) { check(); throw std::runtime_error("Qwen couldn't finish this recipe."); }
        }
        throw std::runtime_error("Qwen didn't finish the recipe. The original text has been kept.");
    } catch (const std::exception & error) {
        env->ThrowNew(env->FindClass("java/lang/IllegalStateException"), error.what());
        return nullptr;
    }
}
