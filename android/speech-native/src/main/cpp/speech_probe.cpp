#include "speech_engine.hpp"
#include <fstream>
#include <iostream>
int main(int argc, char ** argv) {
    if (argc != 3) return 2;
    std::ifstream in(argv[2], std::ios::binary);
    std::vector<float> audio; short v;
    while (in.read(reinterpret_cast<char *>(&v), 2)) audio.push_back(v / 32768.f);
    try { std::cout << dishweaver_speech::transcribe(argv[1], audio) << '\n'; }
    catch (const std::exception & e) { std::cerr << e.what() << '\n'; return 1; }
}
