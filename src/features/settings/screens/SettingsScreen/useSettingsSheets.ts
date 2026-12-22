import type {ThemeMode} from '../../../../ui/context/ThemeContext';
import {useTranslation} from 'react-i18next';
import {SheetManager} from 'react-native-actions-sheet';
import {useDialog} from '../../../../ui/context/DialogContext';
import {useBudgetScopes} from '../../../../ui/hooks/useBudgetScopes';
import {useRenameSheet} from '../../../../ui/hooks/useUserName';
import {logRejection} from '../../../../platform/errorLog';
import type {useSettings} from './useSettings';

type Settings = ReturnType<typeof useSettings>;

export const useSettingsSheets = ({preferences, budget}: Pick<Settings, 'preferences' | 'budget'>) => {
  const {t} = useTranslation();
  const {showAlert} = useDialog();
  const budgetScopes = useBudgetScopes(budget.yearMonth);
  const {currency, theme, weekStart} = preferences;

  const openBudgetSheet = () => {
    void SheetManager.show('budget-sheet', {
      payload: {
        currencySymbol: currency.symbol,
        currencyCode: currency.code,
        monthLabel: budget.monthLabel,
        scopes: budgetScopes,
        onSave: (amount: number, everyMonth: boolean, categoryId?: string) =>
          logRejection(budget.save(amount, everyMonth, categoryId)),
        onRemove: (isRecurring: boolean, categoryId?: string) => logRejection(budget.remove(isRecurring, categoryId)),
      },
    });
  };

  const openCurrencySheet = () => {
    void SheetManager.show('currency-picker-sheet', {
      payload: {
        selectedCurrency: {code: '', name: currency.name, symbol: currency.symbol},
        onSelect: (picked: {code: string; name: string; symbol: string}) => {
          logRejection(currency.update(picked));
        },
      },
    });
  };

  const openNoiseFloor = () => {
    logRejection(
      showAlert({
        type: 'info',
        message: t('settings.whatLeavesDeviceBody'),
        bullets: [
          {icon: 'shopping-bag', text: t('settings.whatLeavesDeviceStore')},
          {icon: 'share-2', text: t('settings.whatLeavesDeviceExports')},
          {icon: 'hard-drive', text: t('settings.whatLeavesDeviceBackup')},
          {icon: 'eye-off', text: t('settings.whatLeavesDeviceAccess')},
        ],
      }),
    );
  };

  const openWeekStartPicker = () => {
    void SheetManager.show('week-start-picker-sheet', {
      payload: {current: weekStart.day, onSelect: weekStart.select},
    });
  };

  const openThemePicker = () => {
    void SheetManager.show('theme-picker-sheet', {
      payload: {
        currentTheme: theme.mode,
        onSelect: (mode: ThemeMode) => {
          logRejection(theme.select(mode));
        },
      },
    });
  };

  const openBalanceSheet = () => {
    void SheetManager.show('balance-sheet');
  };

  return {
    openBalanceSheet,
    openBudgetSheet,
    openCurrencySheet,
    openNoiseFloor,
    openWeekStartPicker,
    openThemePicker,
    openNameSheet: useRenameSheet(),
  };
};
