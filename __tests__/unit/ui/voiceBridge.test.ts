import {cancelVoiceListening, isOnDeviceVoiceAvailable, stopVoiceListening} from '../../../src/ui/voiceBridge';

const mockAvailable = jest.fn(async () => true);
const mockStop = jest.fn();
const mockCancel = jest.fn();

jest.mock('../../../src/native/specs/NativeVoiceInput', () => ({
  __esModule: true,
  default: {
    isOnDeviceAvailable: () => mockAvailable(),
    stopListening: () => mockStop(),
    cancelListening: () => mockCancel(),
  },
}));

describe('voiceBridge', () => {
  beforeEach(() => {
    mockAvailable.mockClear();
    mockStop.mockClear();
    mockCancel.mockClear();
  });

  it('delegates availability, stop, and cancel to NativeVoiceInput', async () => {
    await expect(isOnDeviceVoiceAvailable()).resolves.toBe(true);
    stopVoiceListening();
    cancelVoiceListening();
    expect(mockStop).toHaveBeenCalledTimes(1);
    expect(mockCancel).toHaveBeenCalledTimes(1);
  });
});
