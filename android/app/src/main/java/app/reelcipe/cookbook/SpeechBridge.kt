package app.reelcipe.cookbook

import android.os.SystemClock
import com.google.mlkit.genai.common.DownloadStatus
import com.google.mlkit.genai.common.FeatureStatus
import com.google.mlkit.genai.common.GenAiException
import com.google.mlkit.genai.common.audio.AudioSource
import com.google.mlkit.genai.speechrecognition.SpeechRecognition
import com.google.mlkit.genai.speechrecognition.SpeechRecognizer
import com.google.mlkit.genai.speechrecognition.SpeechRecognizerOptions
import com.google.mlkit.genai.speechrecognition.SpeechRecognizerRequest
import com.google.mlkit.genai.speechrecognition.SpeechRecognizerResponse
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import kotlinx.coroutines.withTimeoutOrNull
import java.io.File
import java.util.Locale
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Minimal Kotlin/coroutine bridge for the pinned alpha SDK
 * com.google.mlkit:genai-speech-recognition:1.0.0-alpha2 (see docs/SDK-GUARDRAILS.md).
 * Every entry point blocks, so it must only be called from the plugin's worker thread.
 * File input only: no fromMic(), no AudioRecord and no microphone capture code.
 * SDK or model failures return an unavailable/error outcome; they never crash the import.
 */
object SpeechBridge {
    const val MODE_ADVANCED = 0
    const val MODE_BASIC = 1
    private const val MAX_TRANSCRIPT = 16000

    /** Result of a status check, model download or file transcription. */
    class Outcome {
        @JvmField var status: String = "unavailable"
        @JvmField var mode: String = ""
        @JvmField var completed: Boolean = false
        @JvmField var truncated: Boolean = false
        @JvmField var noSpeech: Boolean = false
        @JvmField var errorCode: String = ""
        @JvmField var message: String = ""
        @JvmField var elapsedMs: Long = 0
        @JvmField var segments: MutableList<String> = ArrayList()
        /** Absolute start time of each finalized segment, offset by any trimmed window. */
        @JvmField var segmentStartMs: MutableList<Long> = ArrayList()
    }

    fun interface Progress {
        fun onProgress(downloaded: Long, total: Long, complete: Boolean)
    }
    private class TranscriptLimitReached : Exception("Transcript limit reached")

    private fun preferredMode(mode: Int): Int =
        if (mode == MODE_ADVANCED) SpeechRecognizerOptions.Mode.MODE_ADVANCED else SpeechRecognizerOptions.Mode.MODE_BASIC

    private fun modeName(mode: Int) = if (mode == MODE_ADVANCED) "advanced" else "basic"

    private fun statusName(value: Int): String = when (value) {
        FeatureStatus.AVAILABLE -> "available"
        FeatureStatus.DOWNLOADABLE -> "downloadable"
        FeatureStatus.DOWNLOADING -> "downloading"
        else -> "unavailable"
    }

    private fun client(mode: Int): SpeechRecognizer {
        val options = SpeechRecognizerOptions.Builder().apply {
            locale = Locale.US
            preferredMode = preferredMode(mode)
        }.build()
        return SpeechRecognition.getClient(options)
    }

    private suspend fun <T> useClient(mode: Int, block: suspend (SpeechRecognizer) -> T): T {
        val recognizer = client(mode)
        return try {
            block(recognizer)
        } finally {
            withContext(NonCancellable + Dispatchers.IO) { runCatching { recognizer.close() } }
        }
    }

    /** Blocking entry point used by the Java plugin. Never call this on the UI thread. */
    private fun <T> withClient(mode: Int, block: suspend (SpeechRecognizer) -> T): T = runBlocking { useClient(mode, block) }

    private fun describe(error: Throwable): String {
        var cause: Throwable? = error
        while (cause != null) {
            if (cause is GenAiException) return "GenAiException code=${cause.errorCode}: ${cause.message}"
            if (cause.cause === cause) break
            cause = cause.cause
        }
        return error.javaClass.simpleName + ": " + (error.message ?: "no detail")
    }

    private fun outcomeFor(error: Exception, result: Outcome): Outcome = when {
        result.truncated -> {
            result.completed = false; result.status = "partial"; result.errorCode = "TRANSCRIPT_LIMIT"
            result.message = "Audio transcription reached its text limit. Some ingredients or steps may be missing."
            result
        }
        error is TimeoutCancellationException -> {
            result.status = "timeout"; result.message = "The speech engine timed out."; result
        }
        error is CancellationException -> {
            result.status = "cancelled"; result.message = "Speech was cancelled."; result
        }
        else -> {
            if (describe(error).contains("NO_SPEECH_DETECTED", ignoreCase = true)) result.noSpeech = true
            result.status = "error"; result.errorCode = "SPEECH_ERROR"
            result.message = if (result.noSpeech) "No speech was found in this audio."
            else "Speech recognition couldn't run on this phone. Printed recipe text and captions still work."
            result
        }
    }

    /** A missing or broken alpha SDK degrades to no speech while OCR and captions still work. */
    private fun sdkFailure(result: Outcome): Outcome {
        result.status = "unavailable"; result.completed = false; result.errorCode = "SPEECH_SDK_UNAVAILABLE"
        result.message = "Speech recognition isn't available on this phone right now. Printed recipe text and captions still work."
        return result
    }

    /** Advanced and Basic are checked independently; neither implies the other. */
    @JvmStatic
    fun status(mode: Int): Outcome {
        val result = Outcome()
        result.mode = modeName(mode)
        return try {
            result.status = statusName(withClient(mode) { withTimeout(20000) { it.checkStatus() } })
            result
        } catch (error: TimeoutCancellationException) {
            result.status = "timeout"; result.message = "The speech status check timed out."; result
        } catch (error: LinkageError) {
            sdkFailure(result)
        } catch (error: Exception) {
            outcomeFor(error, result)
        }
    }

    /**
     * Downloads the selected model only when the caller already asked the owner.
     * Reports bytes only when Android supplies them.
     */
    @JvmStatic
    fun download(mode: Int, progress: Progress): Outcome {
        val result = Outcome()
        result.mode = modeName(mode)
        return try {
            withClient(mode) { recognizer ->
                when (val ready = withTimeout(20000) { recognizer.checkStatus() }) {
                    FeatureStatus.AVAILABLE -> result.status = "available"
                    FeatureStatus.UNAVAILABLE -> {
                        result.status = "unavailable"
                        result.message = "This phone's speech engine isn't available. No cloud service will be used."
                    }
                    FeatureStatus.DOWNLOADING -> result.status = "downloading"
                    FeatureStatus.DOWNLOADABLE -> {
                        progress.onProgress(0, 0, false)
                        var completed = false
                        withTimeout(300000) {
                            recognizer.download().collect { event ->
                                when (event) {
                                    is DownloadStatus.DownloadStarted -> progress.onProgress(0, event.bytesToDownload, false)
                                    is DownloadStatus.DownloadProgress -> progress.onProgress(event.totalBytesDownloaded, 0, false)
                                    is DownloadStatus.DownloadFailed -> throw event.e
                                    is DownloadStatus.DownloadCompleted -> {
                                        completed = true
                                        progress.onProgress(0, 0, true)
                                    }
                                }
                            }
                        }
                        result.status = statusName(withTimeout(20000) { recognizer.checkStatus() })
                        if (!completed) result.message = "The download ended without a completion signal."
                    }
                    else -> result.status = "unknown"
                }
            }
            result
        } catch (error: TimeoutCancellationException) {
            result.status = "timeout"; result.message = "The speech model download timed out."; result
        } catch (error: LinkageError) {
            sdkFailure(result)
        } catch (error: Exception) {
            outcomeFor(error, result)
        }
    }

    /**
     * ONE_SHOT transcription of a local file. Provisional segments are never accumulated;
     * only finalized text is returned, and a CompletedResponse is required to call it complete.
     */
    @JvmStatic
    fun transcribe(file: File, mode: Int, cancelled: AtomicBoolean, offsetMs: Long): Outcome {
        val result = Outcome()
        result.mode = modeName(mode)
        val started = SystemClock.elapsedRealtime()
        return try {
            withClient(mode) { recognizer ->
                val ready = withTimeout(20000) { recognizer.checkStatus() }
                if (ready != FeatureStatus.AVAILABLE) {
                    result.status = statusName(ready)
                    result.message = "The phone's speech model isn't ready yet."
                    return@withClient
                }
                val source = AudioSource.fromFile(file)
                val buffer = SpeechTranscriptBuffer(MAX_TRANSCRIPT, 120)
                try {
                    val request = SpeechRecognizerRequest.Builder().apply { audioSource = source }.build()
                    withTimeout(720000) {
                        recognizer.startRecognition(request).collect { response ->
                            if (cancelled.get()) throw CancellationException("Cancelled")
                            when (response) {
                                is SpeechRecognizerResponse.FinalTextResponse -> {
                                    val text = response.text.trim()
                                    val start = response.wordTimings.firstOrNull()?.timestampMs ?: 0L
                                    if (!buffer.add(text, offsetMs + start)) throw TranscriptLimitReached()
                                }
                                is SpeechRecognizerResponse.ErrorResponse -> throw response.e
                                is SpeechRecognizerResponse.CompletedResponse -> result.completed = buffer.isComplete(true)
                                else -> Unit // Provisional text may change and is not treated as final.
                            }
                        }
                    }
                    result.status = if (result.completed) "complete" else "incomplete"
                    if (!result.completed && result.segments.isEmpty()) result.message = "Speech ended without a final transcript."
                } finally {
                    result.segments = buffer.segments.toMutableList()
                    result.segmentStartMs = buffer.starts.toMutableList()
                    result.truncated = buffer.isTruncated
                    if (result.truncated) result.completed = false
                    withContext(NonCancellable) {
                        try {
                            withTimeoutOrNull(2000) { recognizer.stopRecognition() }
                        } finally {
                            withContext(Dispatchers.IO) { runCatching { source.close() } }
                        }
                    }
                }
            }
            result.elapsedMs = SystemClock.elapsedRealtime() - started
            result
        } catch (error: LinkageError) {
            result.elapsedMs = SystemClock.elapsedRealtime() - started
            sdkFailure(result)
        } catch (error: Exception) {
            result.elapsedMs = SystemClock.elapsedRealtime() - started
            outcomeFor(error, result)
        }
    }
}
