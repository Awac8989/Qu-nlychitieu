import {parseVoiceExpense} from '../../../../src/domain/voice/parseVoiceExpense';

const FIXED_NOW = new Date(2026, 11, 22, 9, 30, 0); // 2026-12-22 09:30:00

const CATEGORIES = [
  {id: 'cat-food', name: 'Food & Dining'},
  {id: 'cat-transport', name: 'Transport'},
  {id: 'cat-groceries', name: 'Groceries'},
  {id: 'cat-bills', name: 'Bills & Utilities'},
  {id: 'cat-shopping', name: 'Shopping'},
  {id: 'cat-health', name: 'Health'},
  {id: 'cat-entertainment', name: 'Entertainment'},
  {id: 'cat-cafe-vi', name: 'Cà phê'},
];

describe('parseVoiceExpense (offline Vietnamese & English parser)', () => {
  describe('Vietnamese shorthand & colloquial amounts (VND, 0 decimals)', () => {
    it.each([
      ['Ăn phở 45k', 'Ăn phở', 45000, '45000', 'cat-food'],
      ['Uống cà phê 35 nghìn', 'Uống cà phê', 35000, '35000', 'cat-cafe-vi'],
      ['Đổ xăng 70 ngàn', 'Đổ xăng', 70000, '70000', 'cat-transport'],
      ['Trà sữa 55 cành', 'Trà sữa', 55000, '55000', 'cat-food'],
      ['Đóng tiền nhà 3.5tr', 'Đóng tiền nhà', 3500000, '3500000', 'cat-bills'],
      ['Mua giày 1,5 triệu', 'Mua giày', 1500000, '1500000', 'cat-shopping'],
      ['Tiền phòng 2tr5', 'Tiền phòng', 2500000, '2500000', 'cat-bills'],
      ['Sửa xe 2 triệu rưỡi', 'Sửa xe', 2500000, '2500000', 'cat-transport'],
      ['Mua điện thoại 2 củ', 'Mua điện thoại', 2000000, '2000000', 'cat-bills'],
      ['Khám răng 1 củ rưỡi', 'Khám răng', 1500000, '1500000', 'cat-health'],
      ['Đi siêu thị 2 lít', 'Đi siêu thị', 200000, '200000', 'cat-groceries'],
      ['Mua đồ shopee 2 lít rưỡi', 'Mua đồ shopee', 250000, '250000', 'cat-shopping'],
      ['Nhậu với bạn 5 xị', 'Nhậu với bạn', 500000, '500000', 'cat-food'],
      ['Gửi xe 5 chục', 'Gửi xe', 50000, '50000', 'cat-transport'],
      ['Cắt tóc 1 trăm rưỡi', 'Cắt tóc', 150000, '150000', undefined],
      ['Đi xem phim 120.000đ', 'Đi xem phim', 120000, '120000', 'cat-entertainment'],
      ['Mua rau 45,000 vnd', 'Mua rau', 45000, '45000', 'cat-groceries'],
      ['2 ly trà sữa 60000', '2 ly trà sữa', 60000, '60000', 'cat-food'],
    ])('parses "%s"', (input, expectedTitle, expectedAmount, expectedText, expectedCategory) => {
      const result = parseVoiceExpense(input, {categories: CATEGORIES, maxDecimals: 0, now: FIXED_NOW});
      expect(result.title).toBe(expectedTitle);
      expect(result.amount).toBe(expectedAmount);
      expect(result.amountText).toBe(expectedText);
      expect(result.categoryId).toBe(expectedCategory);
    });
  });

  describe('Vietnamese spoken number words', () => {
    it.each([
      ['Ăn bún bò ba mươi lăm nghìn', 'Ăn bún bò', 35000],
      ['Đổ xăng năm chục nghìn', 'Đổ xăng', 50000],
      ['Mua thuốc hai trăm năm mươi nghìn', 'Mua thuốc', 250000],
      ['Đóng tiền điện một triệu hai trăm nghìn', 'Đóng tiền điện', 1200000],
      ['Mua áo một triệu hai', 'Mua áo', 1200000],
      ['Gửi xe mười lăm nghìn', 'Gửi xe', 15000],
      ['Đi ăn trưa trăm rưỡi', 'Đi ăn trưa', 150000],
      ['Đóng tiền mạng hai trăm rưỡi', 'Đóng tiền mạng', 250000],
      ['Mua quà hai triệu rưỡi', 'Mua quà', 2500000],
      ['Đi chợ hai lít', 'Đi chợ', 200000],
    ])('parses spoken words "%s"', (input, expectedTitle, expectedAmount) => {
      const result = parseVoiceExpense(input, {categories: CATEGORIES, maxDecimals: 0, now: FIXED_NOW});
      expect(result.title).toBe(expectedTitle);
      expect(result.amount).toBe(expectedAmount);
    });
  });

  describe('English & decimal currencies (USD, 2 decimals)', () => {
    it.each([
      ['Coffee 4.50', 'Coffee', 4.5, '4.5', 'cat-food'],
      ['Spent $12.75 lunch', 'Lunch', 12.75, '12.75', 'cat-food'],
      ['Paid 15 dollars taxi', 'Taxi', 15, '15', 'cat-transport'],
      ['Bought pharmacy medicine 23.40', 'Pharmacy medicine', 23.4, '23.4', 'cat-health'],
    ])('parses "%s"', (input, expectedTitle, expectedAmount, expectedText, expectedCategory) => {
      const result = parseVoiceExpense(input, {categories: CATEGORIES, maxDecimals: 2, now: FIXED_NOW});
      expect(result.title).toBe(expectedTitle);
      expect(result.amount).toBe(expectedAmount);
      expect(result.amountText).toBe(expectedText);
      expect(result.categoryId).toBe(expectedCategory);
    });
  });

  describe('relative and calendar dates', () => {
    it('extracts today phrases without polluting title', () => {
      const result = parseVoiceExpense('Sáng nay ăn phở 45k', {
        categories: CATEGORIES,
        maxDecimals: 0,
        now: FIXED_NOW,
      });
      expect(result.date).toBe('2026-12-22T09:30:00');
      expect(result.title).toBe('Ăn phở');
      expect(result.amount).toBe(45000);
    });

    it('extracts yesterday ("hôm qua" / "yesterday")', () => {
      const vi = parseVoiceExpense('Hôm qua đổ xăng hết 80k', {
        categories: CATEGORIES,
        maxDecimals: 0,
        now: FIXED_NOW,
      });
      expect(vi.date).toBe('2026-12-21T12:00:00');
      expect(vi.title).toBe('Đổ xăng');
      expect(vi.amount).toBe(80000);

      const en = parseVoiceExpense('Yesterday dinner 25', {
        categories: CATEGORIES,
        maxDecimals: 2,
        now: FIXED_NOW,
      });
      expect(en.date).toBe('2026-12-21T12:00:00');
      expect(en.title).toBe('Dinner');
      expect(en.amount).toBe(25);
    });

    it('extracts two days ago ("hôm kia")', () => {
      const result = parseVoiceExpense('Hôm kia mua rau 30k', {
        categories: CATEGORIES,
        maxDecimals: 0,
        now: FIXED_NOW,
      });
      expect(result.date).toBe('2026-12-20T12:00:00');
      expect(result.title).toBe('Mua rau');
      expect(result.amount).toBe(30000);
    });

    it('extracts explicit DD/MM date without confusing it for an amount', () => {
      const result = parseVoiceExpense('Ngày 15/12 đóng tiền mạng 220k', {
        categories: CATEGORIES,
        maxDecimals: 0,
        now: FIXED_NOW,
      });
      expect(result.date).toBe('2026-12-15T12:00:00');
      expect(result.title).toBe('Đóng tiền mạng');
      expect(result.amount).toBe(220000);
    });

    it('never returns a future date', () => {
      const result = parseVoiceExpense('Ngày 25/12 mua quà 300k', {
        categories: CATEGORIES,
        maxDecimals: 0,
        now: FIXED_NOW,
      });
      expect(result.date).toBeUndefined();
      expect(result.amount).toBe(300000);
    });
  });

  describe('filler cleaning & edge cases', () => {
    it('strips leading conversational fillers cleanly', () => {
      const result = parseVoiceExpense('Mình vừa chi trả tiền ăn cơm hết 55k', {
        categories: CATEGORIES,
        maxDecimals: 0,
        now: FIXED_NOW,
      });
      expect(result.title).toBe('Ăn cơm');
      expect(result.amount).toBe(55000);
    });

    it('handles utterances with no amount gracefully', () => {
      const result = parseVoiceExpense('Mua cà phê sữa đá', {
        categories: CATEGORIES,
        maxDecimals: 0,
        now: FIXED_NOW,
      });
      expect(result.title).toBe('Mua cà phê sữa đá');
      expect(result.amount).toBeNull();
      expect(result.amountText).toBe('');
      expect(result.categoryId).toBe('cat-cafe-vi');
    });

    it('returns empty result for blank input', () => {
      const result = parseVoiceExpense('   ', {categories: CATEGORIES, maxDecimals: 0, now: FIXED_NOW});
      expect(result).toEqual({title: '', amountText: '', amount: null, rawTranscript: ''});
    });

    it('handles amount-only, punctuation-only, empty-category, and long-title inputs', () => {
      const amountOnly = parseVoiceExpense('45k', {categories: CATEGORIES, maxDecimals: 0, now: FIXED_NOW});
      expect(amountOnly).toMatchObject({title: '', amount: 45000, amountText: '45000', categoryId: undefined});

      const punctOnly = parseVoiceExpense('!!!', {categories: CATEGORIES, maxDecimals: 0, now: FIXED_NOW});
      expect(punctOnly).toMatchObject({title: '', amount: null, amountText: '', categoryId: undefined});

      const combiningOnly = parseVoiceExpense('\u0301', {categories: CATEGORIES, maxDecimals: 0, now: FIXED_NOW});
      expect(combiningOnly.categoryId).toBeUndefined();

      const noCategories = parseVoiceExpense('Ăn phở 45k', {categories: [], maxDecimals: 0, now: FIXED_NOW});
      expect(noCategories.categoryId).toBeUndefined();

      const longTitle = parseVoiceExpense(
        'Mua rất nhiều đồ ăn vặt và trái cây tươi ngon tại siêu thị gần nhà cuối tuần 250k',
        {categories: CATEGORIES, maxDecimals: 0, now: FIXED_NOW},
      );
      expect(longTitle.amount).toBe(250000);
      expect(longTitle.title.length).toBeLessThanOrEqual(60);
    });
  });
});
