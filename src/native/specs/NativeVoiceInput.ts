import type {TurboModule} from 'react-native';
import {TurboModuleRegistry} from 'react-native';

/**
 * Android only (offline on-device voice input): wraps Android's
 * SpeechRecognizer (createOnDeviceSpeechRecognizer on API 31+, falling back
 * to EXTRA_PREFER_OFFLINE on older devices). Null on iOS and Jest.
 */
/** @internal codegen — RN codegen reads this to generate NativeVoiceInputSpec. */
export interface Spec extends TurboModule {
  /** True when the device has a local SpeechRecognizer service available. */
  isOnDeviceAvailable(): Promise<boolean>;
  /** Captures a single utterance offline in `locale` (e.g. "vi-VN") and resolves with the final transcript. */
  listenOnce(locale: string): Promise<string>;
  /** Ends capture early and triggers final recognition for audio captured so far. */
  stopListening(): void;
  /** Cancels capture immediately and releases the microphone. */
  cancelListening(): void;
}

export default TurboModuleRegistry.get<Spec>('NativeVoiceInput');
