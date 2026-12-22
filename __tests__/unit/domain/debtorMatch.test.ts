import {formatDebtorName, matchDebtorByName} from '../../../src/domain/debtorMatch';

const DEBTORS = [
  {id: 'p-nam', title: 'Nam', type: 'Person', debtorStatus: true},
  {id: 'p-anh-hung', title: 'Anh Hùng', type: 'Person', debtorStatus: true},
  {id: 'p-chi-lan', title: 'Chị Lan', type: 'Person', debtorStatus: true},
  {id: 'p-inactive', title: 'Dũng', type: 'Person', debtorStatus: false},
  {id: 'a-nam', title: 'Nam', type: 'Loan', debtorStatus: true},
  {id: 'a-fe', title: 'FE Credit', type: 'Credit Card', debtorStatus: true},
];

describe('formatDebtorName', () => {
  it('trims, collapses spaces, strips outer punctuation, and title-cases Vietnamese names', () => {
    expect(formatDebtorName('  anh   HÙNG  ')).toBe('Anh Hùng');
    expect(formatDebtorName('tú')).toBe('Tú');
    expect(formatDebtorName('đức anh')).toBe('Đức Anh');
    expect(formatDebtorName('minh-tuấn')).toBe('Minh-Tuấn');
    expect(formatDebtorName('a--b')).toBe('A--B');
    expect(formatDebtorName(',  chị lan! ')).toBe('Chị Lan');
    expect(formatDebtorName('   ')).toBe('');
    expect(formatDebtorName(' , - ! ')).toBe('');
  });
});

describe('matchDebtorByName', () => {
  it('Pass 1: matches exact normalized name accent-insensitively and prioritizes people over accounts', () => {
    expect(matchDebtorByName('anh hung', DEBTORS)).toEqual({id: 'p-anh-hung', title: 'Anh Hùng'});
    expect(matchDebtorByName('NAM', DEBTORS)).toEqual({id: 'p-nam', title: 'Nam'});
    expect(matchDebtorByName('fe credit', DEBTORS)).toEqual({id: 'a-fe', title: 'FE Credit'});
  });

  it('ignores inactive debtors', () => {
    expect(matchDebtorByName('Dũng', DEBTORS)).toBeNull();
  });

  it('prefers diacritic-exact match when two debtors share the same stripped form', () => {
    const similar = [
      {id: 'p-hung-u', title: 'Anh Hưng', type: 'Person', debtorStatus: true},
      {id: 'p-hung-o', title: 'Anh Hùng', type: 'Person', debtorStatus: true},
    ];
    expect(matchDebtorByName('Anh Hùng', similar)).toEqual({id: 'p-hung-o', title: 'Anh Hùng'});
    expect(matchDebtorByName('Anh Hưng', similar)).toEqual({id: 'p-hung-u', title: 'Anh Hưng'});
    // Unaccented query is ambiguous between Hùng and Hưng → returns null.
    expect(matchDebtorByName('anh hung', similar)).toBeNull();
  });

  it('Pass 2: matches via honorific stripping ONLY when uniquely 1 debtor matches', () => {
    // Query without honorific matches sole "Anh Hùng".
    expect(matchDebtorByName('Hùng', DEBTORS)).toEqual({id: 'p-anh-hung', title: 'Anh Hùng'});
    expect(matchDebtorByName('hung', DEBTORS)).toEqual({id: 'p-anh-hung', title: 'Anh Hùng'});

    // Query with honorific matches sole bare "Nam".
    expect(matchDebtorByName('Anh Nam', DEBTORS)).toEqual({id: 'p-nam', title: 'Nam'});
    expect(matchDebtorByName('bạn Nam', DEBTORS)).toEqual({id: 'p-nam', title: 'Nam'});
  });

  it('Pass 2: refuses ambiguous honorific matches and conflicting explicit honorifics', () => {
    const withUncle = [...DEBTORS, {id: 'p-chu-hung', title: 'Chú Hùng', type: 'Person', debtorStatus: true}];
    // Both "Anh Hùng" and "Chú Hùng" strip to "hung" → must NOT silently pick one.
    expect(matchDebtorByName('Hùng', withUncle)).toBeNull();
    expect(matchDebtorByName('hung', withUncle)).toBeNull();

    // Explicit "Chú Hùng" must NOT merge into sole "Anh Hùng".
    expect(matchDebtorByName('Chú Hùng', DEBTORS)).toBeNull();
  });

  it('does not strip bare single-word honorific names like Ba / Bà', () => {
    const family = [
      {id: 'p-ba-dad', title: 'Ba', type: 'Person', debtorStatus: true},
      {id: 'p-ba-gran', title: 'Bà', type: 'Person', debtorStatus: true},
    ];
    expect(matchDebtorByName('Ba', family)).toEqual({id: 'p-ba-dad', title: 'Ba'});
    expect(matchDebtorByName('Bà', family)).toEqual({id: 'p-ba-gran', title: 'Bà'});
  });

  it('returns null for blank input, combining marks only, inactive-only list, or empty list', () => {
    expect(matchDebtorByName('   ', DEBTORS)).toBeNull();
    expect(matchDebtorByName('\u0301', DEBTORS)).toBeNull();
    expect(matchDebtorByName('Nam', [])).toBeNull();
    expect(
      matchDebtorByName('Dũng', [{id: 'p-inactive', title: 'Dũng', type: 'Person', debtorStatus: false}]),
    ).toBeNull();
  });

  it('Pass 2: handles accented query against unaccented/similar titles and falls back to accounts', () => {
    // Accented query "Hùng" has 0 exact-core matches against unaccented "Anh Hung", so falls through to sole compatible match.
    const unaccented = [{id: 'p-hung', title: 'Anh Hung', type: 'Person', debtorStatus: true}];
    expect(matchDebtorByName('Hùng', unaccented)).toEqual({id: 'p-hung', title: 'Anh Hung'});

    // Accented query "Hùng" disambiguates between "Anh Hùng" and "Anh Hưng" via exact-core match.
    const similar = [
      {id: 'p-hung-u', title: 'Anh Hưng', type: 'Person', debtorStatus: true},
      {id: 'p-hung-o', title: 'Anh Hùng', type: 'Person', debtorStatus: true},
    ];
    expect(matchDebtorByName('Hùng', similar)).toEqual({id: 'p-hung-o', title: 'Anh Hùng'});

    // Falls through to Pass 2 on non-person accounts when no person matches.
    const accountOnly = [{id: 'a-hung', title: 'Anh Hùng', type: 'Loan', debtorStatus: true}];
    expect(matchDebtorByName('Hùng', accountOnly)).toEqual({id: 'a-hung', title: 'Anh Hùng'});
  });
});
