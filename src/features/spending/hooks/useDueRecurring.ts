import {useCallback, useState} from 'react';
import {useAppSelector} from '../../../store/hooks';
import {selectUserId} from '../../../store/slices/userIdSlice';
import {
  confirmDueRecurringRule,
  getDueRecurringRules,
  skipDueRecurringRule,
  type RecurringRuleData,
} from '../../../data/services/recurringService';
import {useFreshWhileFocused} from '../../../ui/hooks/useFreshWhileFocused';
import {logRejection} from '../../../platform/errorLog';

const DUE_TABLES = ['recurring_rules'] as const;

export const useDueRecurring = () => {
  const userId = useAppSelector(selectUserId);
  const [dueRules, setDueRules] = useState<RecurringRuleData[]>([]);

  const load = useCallback(() => {
    if (!userId) {
      return;
    }
    logRejection(getDueRecurringRules(userId).then(setDueRules));
  }, [userId]);

  useFreshWhileFocused(load, DUE_TABLES);

  const confirmRule = useCallback((rule: RecurringRuleData) => {
    logRejection(confirmDueRecurringRule(rule));
  }, []);

  const skipRule = useCallback((rule: RecurringRuleData) => {
    logRejection(skipDueRecurringRule(rule));
  }, []);

  return {dueRules, confirmRule, skipRule};
};
