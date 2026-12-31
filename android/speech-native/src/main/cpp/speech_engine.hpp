#pragma once
#include <atomic>
#include <string>
#include <vector>
namespace dishweaver_speech {
extern std::atomic<bool> cancelled;
std::string transcribe(const std::string & path, const std::vector<float> & audio);
}
