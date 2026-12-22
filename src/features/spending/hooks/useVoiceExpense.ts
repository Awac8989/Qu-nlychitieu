import {useCallback, useEffect, useRef, useState} from 'react';
import {useTranslation} from 'react-i18next';
import {useAppSelector} from '../../../store/hooks';
import {selectUserId} from '../../../store/slices/userIdSlice';
import {selectCurrencyCode} from '../../../store/slices/currencyDataSlice';
import {selectActiveCategories} from '../../../store/slices/categoryDataSlice';
import {findCategoryIdForTitle} from '../../../data/services/expenseService';
import {getCurrencyDecimals} from '../../../platform/currencyLocale';
import {parseVoiceExpense} from '../../../domain/voice/parseVoiceExpense';
import {
  cancelVoiceListening,
  isOnDeviceVoiceAvailable,
  listenVoiceOnce,
  requestMicrophonePermission,
  stopVoiceListening,
} from '../../../ui/voiceBridge';

export type VoiceStatusKind = 'idle' | 'listening' | 'applied' | 'warning' | 'error';

const VOICE_LOCALE = 'vi-VN';

interface VoiceExpenseDraft {
  title: string;
  amountText: string;
  date?: string;
  categoryId?: string;
}

const errorCodeOf = (error: unknown): string => {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as {code?: unknown}).code;
    if (typeof code === 'string') {
      return code;
    }
  }
  return 'ERROR';
};

/**
 * Pure Vietnamese (vi-VN) offline voice capture + expense parsing for ExpenseEntry.
 */
export const useVoiceExpense = (onApply: (draft: VoiceExpenseDraft) => void) => {
  const {t} = useTranslation();
  const userId = useAppSelector(selectUserId);
  const currencyCode = useAppSelector(selectCurrencyCode);
  const categories = useAppSelector(selectActiveCategories);

  const [transcript, setTranscript] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [nativeAvailable, setNativeAvailable] = useState(false);
  const [statusKind, setStatusKind] = useState<VoiceStatusKind>('idle');
  const [statusMessage, setStatusMessage] = useState('');
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    isOnDeviceVoiceAvailable()
      .then(available => {
        if (mounted.current) {
          setNativeAvailable(available);
        }
      })
      .catch(() => {
        if (mounted.current) {
          setNativeAvailable(false);
        }
      });
    return () => {
      mounted.current = false;
      cancelVoiceListening();
    };
  }, []);

  const applyTranscript = useCallback(
    async (rawText: string) => {
      const trimmed = rawText.trim();
      if (!trimmed) {
        return;
      }
      const maxDecimals = getCurrencyDecimals(currencyCode);
      const parsed = parseVoiceExpense(trimmed, {categories, maxDecimals});

      let resolvedCategoryId = parsed.categoryId;
      if (userId && parsed.title) {
        try {
          const historyCategoryId = await findCategoryIdForTitle(userId, parsed.title);
          if (historyCategoryId && categories.some(c => c.id === historyCategoryId)) {
            resolvedCategoryId = historyCategoryId;
          }
        } catch {
          // Keep offline heuristic match if history lookup fails.
        }
      }

      if (!mounted.current) {
        return;
      }

      onApply({
        title: parsed.title,
        amountText: parsed.amountText,
        date: parsed.date,
        categoryId: resolvedCategoryId,
      });

      if (parsed.amount !== null) {
        setStatusKind('applied');
        setStatusMessage(t('voice.appliedHint'));
      } else {
        setStatusKind('warning');
        setStatusMessage(t('voice.noAmountFound'));
      }
    },
    [categories, currencyCode, onApply, t, userId],
  );

  const toggleListening = useCallback(async () => {
    if (isListening) {
      stopVoiceListening();
      return;
    }

    if (!nativeAvailable) {
      setStatusKind('warning');
      setStatusMessage(t('voice.unavailableFallback'));
      return;
    }

    const granted = await requestMicrophonePermission();
    if (!mounted.current) {
      return;
    }
    if (!granted) {
      setStatusKind('error');
      setStatusMessage(t('voice.permissionDenied'));
      return;
    }

    setIsListening(true);
    setStatusKind('listening');
    setStatusMessage(t('voice.listening'));

    try {
      const finalText = await listenVoiceOnce(VOICE_LOCALE, partial => {
        if (mounted.current) {
          setTranscript(partial);
        }
      });
      if (!mounted.current) {
        return;
      }
      setIsListening(false);
      setTranscript(finalText);
      await applyTranscript(finalText);
    } catch (error) {
      if (!mounted.current) {
        return;
      }
      setIsListening(false);
      const code = errorCodeOf(error);
      if (code === 'CANCELLED') {
        setStatusKind('idle');
        setStatusMessage('');
        return;
      }
      if (code === 'PERMISSION_DENIED') {
        setStatusKind('error');
        setStatusMessage(t('voice.permissionDenied'));
      } else if (code === 'LANGUAGE_NOT_DOWNLOADED') {
        setStatusKind('warning');
        setStatusMessage(t('voice.offlinePackMissing'));
      } else if (code === 'OFFLINE_UNAVAILABLE') {
        setStatusKind('warning');
        setStatusMessage(t('voice.unavailableFallback'));
      } else if (code === 'NO_MATCH' || code === 'SPEECH_TIMEOUT') {
        setStatusKind('warning');
        setStatusMessage(t('voice.noSpeechHeard'));
      } else {
        setStatusKind('error');
        setStatusMessage(t('voice.errorGeneric'));
      }
    }
  }, [applyTranscript, isListening, nativeAvailable, t]);

  return {
    transcript,
    setTranscript,
    isListening,
    toggleListening,
    applyTranscript,
    statusKind,
    statusMessage,
  };
};
