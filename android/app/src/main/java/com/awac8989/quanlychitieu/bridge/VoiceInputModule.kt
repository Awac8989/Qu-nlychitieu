package com.awac8989.quanlychitieu.bridge

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.modules.core.DeviceEventManagerModule

/**
 * On-device offline voice input (Android only; iOS sees null and falls back
 * to the inline natural-language text box / keyboard voice typing).
 *
 * Uses SpeechRecognizer.createOnDeviceSpeechRecognizer on Android 12+ (API 31+)
 * and falls back to createSpeechRecognizer with EXTRA_PREFER_OFFLINE=true on
 * older Android versions. The release manifest holds no INTERNET permission, so
 * recognition stays strictly on-device.
 */
class VoiceInputModule(context: ReactApplicationContext) : NativeVoiceInputSpec(context) {

  private var recognizer: SpeechRecognizer? = null
  private var pendingPromise: Promise? = null

  override fun isOnDeviceAvailable(promise: Promise) {
    UiThreadUtil.runOnUiThread {
      val ctx = reactApplicationContext
      val available =
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            SpeechRecognizer.isOnDeviceRecognitionAvailable(ctx) ||
                SpeechRecognizer.isRecognitionAvailable(ctx)
          } else {
            SpeechRecognizer.isRecognitionAvailable(ctx)
          }
      promise.resolve(available)
    }
  }

  override fun listenOnce(locale: String, promise: Promise) {
    UiThreadUtil.runOnUiThread {
      val ctx = reactApplicationContext
      val hasPermission =
          ContextCompat.checkSelfPermission(ctx, Manifest.permission.RECORD_AUDIO) ==
              PackageManager.PERMISSION_GRANTED
      if (!hasPermission) {
        promise.reject("PERMISSION_DENIED", "RECORD_AUDIO permission not granted")
        return@runOnUiThread
      }

      // Tear down any stale session before starting a fresh one.
      rejectPending("CANCELLED", "Superseded by a new voice session")
      destroyRecognizerOnMainThread()

      val sr = createOfflineRecognizer()
      if (sr == null) {
        promise.reject("OFFLINE_UNAVAILABLE", "No on-device speech recognizer available")
        return@runOnUiThread
      }

      recognizer = sr
      pendingPromise = promise

      sr.setRecognitionListener(
          object : RecognitionListener {
            override fun onReadyForSpeech(params: Bundle?) = Unit

            override fun onBeginningOfSpeech() = Unit

            override fun onRmsChanged(rmsdB: Float) = Unit

            override fun onBufferReceived(buffer: ByteArray?) = Unit

            override fun onEndOfSpeech() = Unit

            override fun onError(error: Int) {
              val code = mapSpeechErrorCode(error)
              rejectPending(code, "Speech recognition error ($error)")
              destroyRecognizerOnMainThread()
            }

            override fun onResults(results: Bundle?) {
              val text =
                  results
                      ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                      ?.firstOrNull()
                      ?.trim()
                      .orEmpty()
              val target = pendingPromise
              pendingPromise = null
              destroyRecognizerOnMainThread()
              if (target == null) return
              if (text.isEmpty()) {
                target.reject("NO_MATCH", "No speech recognized")
              } else {
                target.resolve(text)
              }
            }

            override fun onPartialResults(partialResults: Bundle?) {
              val text =
                  partialResults
                      ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                      ?.firstOrNull()
                      ?.trim()
                      .orEmpty()
              if (text.isNotEmpty()) {
                emitPartial(text)
              }
            }

            override fun onEvent(eventType: Int, params: Bundle?) = Unit
          },
      )

      val intent =
          Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(
                RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                RecognizerIntent.LANGUAGE_MODEL_FREE_FORM,
            )
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, locale)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, locale)
            putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
            putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
          }

      try {
        sr.startListening(intent)
      } catch (err: Exception) {
        rejectPending("OFFLINE_UNAVAILABLE", err.message ?: "Failed to start recognizer")
        destroyRecognizerOnMainThread()
      }
    }
  }

  override fun stopListening() {
    UiThreadUtil.runOnUiThread {
      try {
        recognizer?.stopListening()
      } catch (_: Exception) {
        // Ignore if recognizer already stopped or destroyed.
      }
    }
  }

  override fun cancelListening() {
    UiThreadUtil.runOnUiThread {
      rejectPending("CANCELLED", "Voice capture cancelled")
      destroyRecognizerOnMainThread()
    }
  }

  override fun invalidate() {
    UiThreadUtil.runOnUiThread {
      rejectPending("CANCELLED", "Module invalidated")
      destroyRecognizerOnMainThread()
    }
    super.invalidate()
  }

  private fun createOfflineRecognizer(): SpeechRecognizer? {
    val ctx = reactApplicationContext
    return try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
          SpeechRecognizer.isOnDeviceRecognitionAvailable(ctx)) {
        SpeechRecognizer.createOnDeviceSpeechRecognizer(ctx)
      } else if (SpeechRecognizer.isRecognitionAvailable(ctx)) {
        SpeechRecognizer.createSpeechRecognizer(ctx)
      } else {
        null
      }
    } catch (_: Exception) {
      null
    }
  }

  private fun emitPartial(text: String) {
    if (!reactApplicationContext.hasActiveReactInstance()) return
    try {
      reactApplicationContext
          .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
          .emit(PARTIAL_EVENT, text)
    } catch (_: Exception) {
      // Ignore if JS event emitter is tearing down.
    }
  }

  private fun rejectPending(code: String, message: String) {
    val target = pendingPromise ?: return
    pendingPromise = null
    target.reject(code, message)
  }

  private fun destroyRecognizerOnMainThread() {
    val current = recognizer ?: return
    recognizer = null
    try {
      current.cancel()
    } catch (_: Exception) {
      // Best-effort cancel before destroy.
    }
    try {
      current.destroy()
    } catch (_: Exception) {
      // Best-effort release of microphone and service binding.
    }
  }

  companion object {
    const val PARTIAL_EVENT = "VoiceInputPartial"
    // API 31+ SpeechRecognizer error constants as plain ints so minSdk 24 stays warning-free.
    private const val ERROR_LANGUAGE_NOT_SUPPORTED_CODE = 12
    private const val ERROR_LANGUAGE_UNAVAILABLE_CODE = 13

    /** Maps Android SpeechRecognizer error codes to stable JS error codes. */
    @JvmStatic
    fun mapSpeechErrorCode(error: Int): String =
        when (error) {
          SpeechRecognizer.ERROR_NO_MATCH -> "NO_MATCH"
          SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "SPEECH_TIMEOUT"
          SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "PERMISSION_DENIED"
          SpeechRecognizer.ERROR_AUDIO -> "AUDIO"
          SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> "BUSY"
          SpeechRecognizer.ERROR_NETWORK,
          SpeechRecognizer.ERROR_NETWORK_TIMEOUT,
          SpeechRecognizer.ERROR_SERVER,
          ERROR_LANGUAGE_NOT_SUPPORTED_CODE,
          ERROR_LANGUAGE_UNAVAILABLE_CODE -> "LANGUAGE_NOT_DOWNLOADED"
          else -> "ERROR"
        }
  }
}
