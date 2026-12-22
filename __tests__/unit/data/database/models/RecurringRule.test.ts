import {RecurringRule} from '../../../../../src/data/database/models/RecurringRule';

describe('RecurringRule model', () => {
  it('targets the recurring_rules table', () => {
    expect(RecurringRule.table).toBe('recurring_rules');
  });
});
