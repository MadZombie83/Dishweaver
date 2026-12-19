package app.reelcipe.speechprobe

import android.app.Activity
import android.app.AlertDialog
import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.view.View
import android.view.WindowInsets
import android.widget.*
import com.google.mlkit.genai.common.DownloadStatus
import com.google.mlkit.genai.common.FeatureStatus
import com.google.mlkit.genai.common.GenAiException
import com.google.mlkit.genai.common.audio.AudioSource
import com.google.mlkit.genai.speechrecognition.*
import kotlinx.coroutines.*
import java.io.File
import java.util.Locale

/** Separate diagnostic package. Reads bundled audio only; no microphone capture code. */
class MainActivity : Activity() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private var job: Job? = null
    private lateinit var output: TextView
    private lateinit var modes: RadioGroup
    private lateinit var cancel: Button
    private val controls = mutableListOf<View>()
    private val advancedId = View.generateViewId()
    private val basicId = View.generateViewId()

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        val scroll = ScrollView(this)
        val content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(20), dp(20), dp(20))
        }
        scroll.addView(content)
        scroll.setOnApplyWindowInsetsListener { view, insets ->
            val bars = if (Build.VERSION.SDK_INT >= 30) insets.getInsets(WindowInsets.Type.systemBars()) else null
            @Suppress("DEPRECATION")
            view.setPadding(0, bars?.top ?: insets.systemWindowInsetTop, 0, bars?.bottom ?: insets.systemWindowInsetBottom)
            insets
        }
        fun label(text: String, size: Float = 16f) = TextView(this).apply {
            this.text = text
            textSize = size
            setPadding(0, dp(8), 0, dp(8))
            content.addView(this)
        }
        label(if (BuildConfig.PERMISSION_PROBE) "Dishweaver permission test" else "Dishweaver speech test", 24f)
        label(if (BuildConfig.PERMISSION_PROBE)
            "Optional diagnostic: checks whether Android audio permission is required by the speech SDK even for files. Tests use bundled synthetic files only. Granting permission gives this test app Android microphone access; approve or deny it yourself. No microphone capture is implemented in this app."
            else "Checks two local speech engines using bundled synthetic speech and silence. This does not test importing a social link. Downloads start only when you approve Download.")
        label("${Build.MANUFACTURER} ${Build.MODEL}; Android ${Build.VERSION.RELEASE} / API ${Build.VERSION.SDK_INT}")
        modes = RadioGroup(this).apply {
            addView(RadioButton(this@MainActivity).apply { id = advancedId; text = "Advanced (Gemini Nano)" })
            addView(RadioButton(this@MainActivity).apply { id = basicId; text = "Basic (on device)" })
            check(advancedId)
        }
        content.addView(modes)
        controls.add(modes)
        fun action(title: String, click: () -> Unit): Button = Button(this).apply {
            text = title
            isAllCaps = false
            minHeight = dp(48)
            setOnClickListener { click() }
            content.addView(this, LinearLayout.LayoutParams(-1, -2))
        }
        controls.add(action("Check both engines") { checkBoth() })
        if (BuildConfig.PERMISSION_PROBE) {
            controls.add(action("Request Android audio permission") {
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) report("Android RECORD_AUDIO is already granted")
                else requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), 901)
            })
        }
        controls.add(action("Download selected engine") {
            val mode = selectedMode()
            AlertDialog.Builder(this)
                .setTitle("Download ${name(mode)} speech model?")
                .setMessage("Android may download a model over your Internet connection. Its size is shown only if the SDK reports it. Recipe AI and speech have separate readiness. No test audio is uploaded by this app.")
                .setNegativeButton("Cancel", null)
                .setPositiveButton("Download") { _, _ -> download(mode) }.show()
        })
        controls.add(action("Test bundled speech") { recognize("speech.wav") })
        controls.add(action("Test bundled silence") { recognize("silence.wav") })
        cancel = action("Cancel current test") { job?.cancel() }.apply { isEnabled = false }
        label("Expected speech: Use one and a half cups of milk, two tablespoons of sugar, and one quarter teaspoon of salt. Stir, then cook for twenty minutes.")
        output = label(state?.getString("output") ?: "No engine result yet.").apply { setTextIsSelectable(true) }
        if (BuildConfig.PERMISSION_PROBE) report("Android RECORD_AUDIO: ${if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) "granted" else "not granted"}")
        setContentView(scroll)
        scroll.requestApplyInsets()
        if (state == null) checkBoth()
        else report("Screen recreated. Any unfinished test was interrupted; check readiness and retry.")
    }

    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()
    private fun selectedMode() = if (modes.checkedRadioButtonId == advancedId) SpeechRecognizerOptions.Mode.MODE_ADVANCED else SpeechRecognizerOptions.Mode.MODE_BASIC
    private fun name(mode: Int) = if (mode == SpeechRecognizerOptions.Mode.MODE_ADVANCED) "Advanced" else "Basic"
    private fun status(value: Int) = when (value) {
        FeatureStatus.AVAILABLE -> "AVAILABLE"
        FeatureStatus.DOWNLOADABLE -> "DOWNLOADABLE"
        FeatureStatus.DOWNLOADING -> "DOWNLOADING"
        FeatureStatus.UNAVAILABLE -> "UNAVAILABLE"
        else -> "UNKNOWN"
    } + " ($value)"

    private fun report(line: String) {
        // Only bounded synthetic-test output; no audio or transcript logging/network export.
        output.text = (output.text.toString() + "\n" + line).takeLast(24000)
    }

    private fun errorText(error: Throwable): String {
        var cause: Throwable? = error
        while (cause != null) {
            if (cause is GenAiException) return "GenAiException code=${cause.errorCode}: ${cause.message}"
            cause = cause.cause
        }
        return "${error.javaClass.simpleName}: ${error.message}"
    }

    private fun runOperation(block: suspend () -> Unit) {
        if (job?.isActive == true) return
        controls.forEach { view ->
            view.isEnabled = false
            if (view is RadioGroup) for (index in 0 until view.childCount) view.getChildAt(index).isEnabled = false
        }
        cancel.isEnabled = true
        job = scope.launch {
            try { block() }
            catch (error: TimeoutCancellationException) { report("Timed out. No complete result. ${errorText(error)}") }
            catch (error: CancellationException) { report("Cancelled/interrupted. No complete result."); throw error }
            catch (error: Exception) { report(errorText(error)) }
            finally {
                controls.forEach { view ->
                    view.isEnabled = true
                    if (view is RadioGroup) for (index in 0 until view.childCount) view.getChildAt(index).isEnabled = true
                }
                cancel.isEnabled = false
            }
        }
    }

    private suspend fun <T> withRecognizer(mode: Int, block: suspend (SpeechRecognizer) -> T): T {
        val options = SpeechRecognizerOptions.Builder().apply {
            locale = Locale.US
            preferredMode = mode
        }.build()
        val recognizer = SpeechRecognition.getClient(options)
        try { return block(recognizer) }
        finally { withContext(NonCancellable + Dispatchers.IO) { recognizer.close() } }
    }

    private fun checkBoth() = runOperation {
        for (mode in listOf(SpeechRecognizerOptions.Mode.MODE_ADVANCED, SpeechRecognizerOptions.Mode.MODE_BASIC)) {
            report("Checking ${name(mode)} independently…")
            try {
                val result = withTimeout(20000) { withRecognizer(mode) { it.checkStatus() } }
                report("${name(mode)}: ${status(result)}")
            } catch (error: TimeoutCancellationException) { report("${name(mode)}: status check timed out") }
            catch (error: CancellationException) { throw error }
            catch (error: Exception) { report("${name(mode)}: ${errorText(error)}") }
        }
    }

    private fun download(mode: Int) = runOperation {
        report("${name(mode)}: checking before approved download")
        withRecognizer(mode) { recognizer ->
            when (val ready = withTimeout(20000) { recognizer.checkStatus() }) {
                FeatureStatus.AVAILABLE -> report("${name(mode)} already AVAILABLE; nothing downloaded")
                FeatureStatus.UNAVAILABLE -> report("${name(mode)} UNAVAILABLE; no download started")
                FeatureStatus.DOWNLOADING -> report("${name(mode)} already DOWNLOADING; use Check both engines to recheck")
                FeatureStatus.DOWNLOADABLE -> {
                    var completed = false
                    withTimeout(300000) {
                        recognizer.download().collect { event ->
                            when (event) {
                                is DownloadStatus.DownloadStarted -> report("${name(mode)}: download started; " + if (event.bytesToDownload > 0) "reported size ${event.bytesToDownload} bytes" else "total size not reported")
                                is DownloadStatus.DownloadProgress -> report("${name(mode)}: " + if (event.totalBytesDownloaded >= 0) "${event.totalBytesDownloaded} bytes downloaded" else "downloading; byte count not reported")
                                is DownloadStatus.DownloadFailed -> throw event.e
                                is DownloadStatus.DownloadCompleted -> { completed = true; report("${name(mode)}: SDK reports download complete") }
                            }
                        }
                    }
                    if (!completed) report("${name(mode)} download ended without completion; readiness unconfirmed")
                    report("${name(mode)} after download: ${status(withTimeout(20000) { recognizer.checkStatus() })}")
                }
                else -> report("${name(mode)} unexpected status ${status(ready)}; no download started")
            }
        }
    }

    private fun recognize(asset: String) {
        val mode = selectedMode()
        runOperation {
            report("${name(mode)} / $asset: checking readiness; no automatic download")
            withRecognizer(mode) { recognizer ->
                val ready = withTimeout(20000) { recognizer.checkStatus() }
                report("${name(mode)}: ${status(ready)}")
                if (ready != FeatureStatus.AVAILABLE) return@withRecognizer
                val file = File.createTempFile("probe-", ".wav", cacheDir)
                var source: AudioSource? = null
                val text = mutableListOf<String>()
                var completed = false
                val started = SystemClock.elapsedRealtime()
                try {
                    withContext(Dispatchers.IO) { assets.open(asset).use { input -> file.outputStream().use { input.copyTo(it) } } }
                    val audio = AudioSource.fromFile(file)
                    source = audio
                    val request = SpeechRecognizerRequest.Builder().apply { audioSource = audio }.build()
                    withTimeout(120000) {
                        recognizer.startRecognition(request).collect { response ->
                            when (response) {
                                is SpeechRecognizerResponse.FinalTextResponse -> {
                                    require(text.sumOf { it.length } + response.text.length <= 12000) { "Synthetic transcript exceeds limit" }
                                    text.add(response.text)
                                    report("Final segment: ${response.text}")
                                }
                                is SpeechRecognizerResponse.ErrorResponse -> throw response.e
                                is SpeechRecognizerResponse.CompletedResponse -> completed = true
                                else -> Unit // Provisional text is not accumulated as final text.
                            }
                        }
                    }
                    report("${name(mode)} / $asset: ${if (completed) "COMPLETED" else "INCOMPLETE (no CompletedResponse)"}; ${(SystemClock.elapsedRealtime() - started) / 1000.0}s; ${text.size} finalized segments")
                    if (asset == "silence.wav" && text.any { it.isNotBlank() }) report("Silence produced words: inspect for false positives.")
                    if (asset == "speech.wav" && text.none { it.isNotBlank() }) report("Speech produced no words; this is not a passing speech result.")
                    report("Transcript: ${text.joinToString(" ")}")
                } finally {
                    withContext(NonCancellable) {
                        try { withTimeoutOrNull(2000) { recognizer.stopRecognition() } }
                        finally {
                            withContext(Dispatchers.IO) {
                                try { source?.close() } finally { file.delete() }
                            }
                        }
                    }
                }
            }
        }
    }

    override fun onSaveInstanceState(out: Bundle) {
        out.putString("output", output.text.toString())
        super.onSaveInstanceState(out)
    }
    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == 901) report("Owner permission choice: RECORD_AUDIO ${if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) "granted" else "denied"}. No test starts automatically.")
    }
    override fun onStop() { job?.cancel(); super.onStop() }
    override fun onDestroy() { scope.cancel(); super.onDestroy() }
}
