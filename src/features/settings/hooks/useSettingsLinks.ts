import {useCallback, useMemo} from 'react';
import {Linking} from 'react-native';
import {useTranslation} from 'react-i18next';
import {useDialog} from '../../../ui/context/DialogContext';
import {appendErrorLog} from '../../../platform/errorLog';
import {BUG_REPORT_URL, GITHUB_REPO_URL, PRIVACY_POLICY_URL, TERMS_URL} from '../../../constants/links';

export const useSettingsLinks = () => {
  const {t} = useTranslation();
  const {showAlert} = useDialog();

  const open = useCallback(
    (url: string) => {
      Linking.openURL(url).catch(async (error: unknown) => {
        appendErrorLog(error, false);
        await showAlert({type: 'error', message: t('settings.linkFailed')});
      });
    },
    [showAlert, t],
  );

  return useMemo(
    () => ({
      reportBug: () => open(BUG_REPORT_URL),
      github: () => open(GITHUB_REPO_URL),
      privacyPolicy: () => open(PRIVACY_POLICY_URL),
      terms: () => open(TERMS_URL),
    }),
    [open],
  );
};
