package com.awac8989.quanlychitieu.bridge

import android.speech.SpeechRecognizer
import org.junit.Assert.assertEquals
import org.junit.Test

class VoiceInputModuleTest {

  @Test
  fun mapsSpeechRecognizerErrorsToStableJsCodes() {
    assertEquals("NO_MATCH", VoiceInputModule.mapSpeechErrorCode(SpeechRecognizer.ERROR_NO_MATCH))
    assertEquals(
        "SPEECH_TIMEOUT",
        VoiceInputModule.mapSpeechErrorCode(SpeechRecognizer.ERROR_SPEECH_TIMEOUT),
    )
    assertEquals(
        "PERMISSION_DENIED",
        VoiceInputModule.mapSpeechErrorCode(SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS),
    )
    assertEquals("AUDIO", VoiceInputModule.mapSpeechErrorCode(SpeechRecognizer.ERROR_AUDIO))
    assertEquals("BUSY", VoiceInputModule.mapSpeechErrorCode(SpeechRecognizer.ERROR_RECOGNIZER_BUSY))
    assertEquals(
        "LANGUAGE_NOT_DOWNLOADED",
        VoiceInputModule.mapSpeechErrorCode(SpeechRecognizer.ERROR_NETWORK),
    )
    assertEquals("LANGUAGE_NOT_DOWNLOADED", VoiceInputModule.mapSpeechErrorCode(12))
    assertEquals("LANGUAGE_NOT_DOWNLOADED", VoiceInputModule.mapSpeechErrorCode(13))
    assertEquals("ERROR", VoiceInputModule.mapSpeechErrorCode(999))
  }
}
