import {DebtReminder} from '../../../../../src/data/database/models/DebtReminder';

describe('DebtReminder model', () => {
  it('targets the debt_reminders table with WatermelonDB timestamp decorators', () => {
    expect(DebtReminder.table).toBe('debt_reminders');
    expect('createdAt' in DebtReminder.prototype).toBe(true);
    expect('updatedAt' in DebtReminder.prototype).toBe(true);
  });
});
