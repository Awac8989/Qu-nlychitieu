import {
  BANK_ACCOUNT_NAME,
  DEFAULT_ACCOUNT_NAME,
  bankAccountId,
  defaultAccountId,
} from '../../../../src/data/database/defaultAccount';

describe('defaultAccount helpers', () => {
  it('derives deterministic cash and bank account ids for a user', () => {
    expect(defaultAccountId('u1')).toBe('acct_u1');
    expect(bankAccountId('u1')).toBe('acct_bank_u1');
    expect(DEFAULT_ACCOUNT_NAME).toBe('Cash');
    expect(BANK_ACCOUNT_NAME).toBe('Bank');
  });
});
