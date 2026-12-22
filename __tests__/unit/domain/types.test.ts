import {toAccountType} from '../../../src/domain/types';

describe('toAccountType', () => {
  it('normalises bank and falls back to cash for unknown or empty inputs', () => {
    expect(toAccountType('bank')).toBe('bank');
    expect(toAccountType(' BANK ')).toBe('bank');
    expect(toAccountType('cash')).toBe('cash');
    expect(toAccountType(null)).toBe('cash');
    expect(toAccountType(undefined)).toBe('cash');
    expect(toAccountType('other')).toBe('cash');
  });
});
