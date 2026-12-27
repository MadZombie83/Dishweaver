cmake_minimum_required(VERSION 3.22)
project(dishweaver_qwen LANGUAGES C CXX)
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_POSITION_INDEPENDENT_CODE ON)
# Inference kernels need optimization even in a signed debug/test APK.
add_compile_options(-O3)
include(FetchContent)
# Reproducible upstream source; weights are a separate explicit runtime download.
set(BUILD_SHARED_LIBS OFF CACHE BOOL "" FORCE)
set(LLAMA_BUILD_COMMON OFF CACHE BOOL "" FORCE)
set(LLAMA_BUILD_TESTS OFF CACHE BOOL "" FORCE)
set(LLAMA_BUILD_TOOLS OFF CACHE BOOL "" FORCE)
set(LLAMA_BUILD_EXAMPLES OFF CACHE BOOL "" FORCE)
set(LLAMA_OPENSSL OFF CACHE BOOL "" FORCE)
set(GGML_NATIVE OFF CACHE BOOL "" FORCE)
set(GGML_OPENMP OFF CACHE BOOL "" FORCE)
set(GGML_LLAMAFILE OFF CACHE BOOL "" FORCE)
set(GGML_CPU_KLEIDIAI OFF CACHE BOOL "" FORCE)
FetchContent_Declare(llama
    URL https://github.com/ggml-org/llama.cpp/archive/7b923e60af99239b876f33c192b736623ab573cf.zip
    DOWNLOAD_EXTRACT_TIMESTAMP TRUE
    URL_HASH SHA256=9e050f809e9e798aaf76231f9b991739046a5e5aff29a66a7c14d321bc398aaa)
FetchContent_MakeAvailable(llama)
add_library(dishweaver_qwen SHARED qwen_jni.cpp)
target_link_libraries(dishweaver_qwen PRIVATE llama android log)
target_compile_options(dishweaver_qwen PRIVATE -O3)
# Android 15+ devices can use 16 KB pages.
target_link_options(dishweaver_qwen PRIVATE "-Wl,-z,max-page-size=16384")
