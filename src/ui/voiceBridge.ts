import {DeviceEventEmitter, PermissionsAndroid, Platform} from 'react-native';
import NativeVoiceInput from '../native/specs/NativeVoiceInput';

const PARTIAL_EVENT = 'VoiceInputPartial';

/**
 * The only UI-layer gateway to NativeVoiceInput (allowed by .dependency-cruiser.cjs
 * `native-gateway`). Where the native module is absent (iOS, Jest), callers get
 * safe no-op/false results and fall back cleanly to the editable text input.
 */

export const isOnDeviceVoiceAvailable = async (): Promise<boolean> => {
  if (!NativeVoiceInput) {
    return false;
  }
  try {
    return await NativeVoiceInput.isOnDeviceAvailable();
  } catch {
    return false;
  }
};

export const requestMicrophonePermission = async (): Promise<boolean> => {
  if (Platform.OS !== 'android') {
    return false;
  }
  try {
    const granted = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
    if (granted) {
      return true;
    }
    const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
    return result === PermissionsAndroid.RESULTS.GRANTED;
  } catch {
    return false;
  }
};

export const listenVoiceOnce = async (locale: string, onPartial: (text: string) => void): Promise<string> => {
  if (!NativeVoiceInput) {
    throw Object.assign(new Error('Native voice module unavailable'), {code: 'OFFLINE_UNAVAILABLE'});
  }
  const sub = DeviceEventEmitter.addListener(PARTIAL_EVENT, (partial: unknown) => {
    if (typeof partial === 'string' && partial.length > 0) {
      onPartial(partial);
    }
  });
  try {
    return await NativeVoiceInput.listenOnce(locale);
  } finally {
    sub.remove();
  }
};

export const stopVoiceListening = (): void => {
  NativeVoiceInput?.stopListening();
};

export const cancelVoiceListening = (): void => {
  NativeVoiceInput?.cancelListening();
};
