#include "speech_engine.hpp"
#include "whisper.h"
#include <algorithm>
#include <chrono>
#include <cmath>
#include <memory>
#include <mutex>
#include <stdexcept>
#include <thread>

namespace dishweaver_speech {
std::atomic<bool> cancelled{false};
namespace {
std::mutex operation;
using Clock = std::chrono::steady_clock;
struct Deadline { Clock::time_point end; };
bool abort(void * p) { return cancelled.load() || Clock::now() > static_cast<Deadline *>(p)->end; }
// Never log audio, recognized words, tokens or upstream diagnostics.
void quiet(ggml_log_level, const char *, void *) {}
}
std::string transcribe(const std::string & path, const std::vector<float> & audio) {
    std::unique_lock<std::mutex> lock(operation, std::try_to_lock);
    if (!lock.owns_lock()) throw std::runtime_error("Speech is already busy.");
    if (audio.size() < 4000 || audio.size() > 16000 * 120) throw std::runtime_error("Record between a quarter second and two minutes.");
    Deadline limit{Clock::now() + std::chrono::seconds(180)};
    auto check = [&] { if (abort(&limit)) throw std::runtime_error("Speech was cancelled or took too long. Your text is unchanged."); };
    check();
    double energy = 0;
    for (float v : audio) {
        if (!std::isfinite(v) || std::abs(v) > 1.01f) throw std::runtime_error("Unsupported audio.");
        energy += v * v;
    }
    if (std::sqrt(energy / audio.size()) < .002) return "";
    whisper_log_set(quiet, nullptr);
    whisper_context_params options = whisper_context_default_params();
    options.use_gpu = false;
    std::unique_ptr<whisper_context, decltype(&whisper_free)> ctx(whisper_init_from_file_with_params(path.c_str(), options), whisper_free);
    check();
    if (!ctx) throw std::runtime_error("The speech model could not load. Free some memory or repair the model.");
    auto params = whisper_full_default_params(WHISPER_SAMPLING_GREEDY);
    params.n_threads = std::max(1u, std::min(4u, std::thread::hardware_concurrency()));
    params.language = "en"; params.translate = false; params.no_context = true;
    params.print_special = params.print_progress = params.print_realtime = params.print_timestamps = false;
    params.no_timestamps = true; params.suppress_blank = params.suppress_nst = true;
    params.temperature = params.temperature_inc = 0;
    params.abort_callback = abort; params.abort_callback_user_data = &limit;
    params.encoder_begin_callback = [](whisper_context *, whisper_state *, void * p) { return !abort(p); };
    params.encoder_begin_callback_user_data = &limit;
    int result = whisper_full(ctx.get(), params, audio.data(), static_cast<int>(audio.size()));
    check();
    if (result != 0) throw std::runtime_error("Speech recognition failed. Your text is unchanged.");
    std::string text;
    for (int i = 0; i < whisper_full_n_segments(ctx.get()); ++i) {
        // Exclude silence/uncertain segments. Remaining text still requires user review.
        if (whisper_full_get_segment_no_speech_prob(ctx.get(), i) > .6f) continue;
        float probability = 0; int count = 0;
        for (int j = 0; j < whisper_full_n_tokens(ctx.get(), i); ++j) {
            auto token = whisper_full_get_token_data(ctx.get(), i, j);
            if (token.id < whisper_token_eot(ctx.get())) { probability += token.p; ++count; }
        }
        if (count && probability / count < .45f) continue;
        text += whisper_full_get_segment_text(ctx.get(), i);
        if (text.size() > 24000) throw std::runtime_error("The transcript is too long. Record a shorter chunk.");
    }
    return text;
}
}
