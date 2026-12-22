import {parseVoiceEntries} from '../../../../src/domain/voice/parseVoiceEntries';

// Tuesday, 2026-12-22 09:30:00 local time.
const FIXED_NOW = new Date(2026, 11, 22, 9, 30, 0);

const CATEGORIES = [
  {id: 'cat-food', name: 'Ăn uống'},
  {id: 'cat-transport', name: 'Di chuyển'},
  {id: 'cat-bills', name: 'Hóa đơn & Tiện ích'},
  {id: 'cat-shopping', name: 'Mua sắm'},
];

const parse = (input: string) =>
  parseVoiceEntries(input, {
    categories: CATEGORIES,
    maxDecimals: 0,
    now: FIXED_NOW,
  });

describe('parseVoiceEntries (multi-entry offline Vietnamese expense/income/debt/reminder parser)', () => {
  it('splits comma- and connector-separated expenses and shares a leading date', () => {
    const entries = parse('Sáng nay ăn phở 45k, cà phê 35 nghìn và đổ xăng 70k');
    expect(entries).toHaveLength(3);
    expect(entries[0]).toMatchObject({
      kind: 'expense',
      title: 'Ăn phở',
      amount: 45000,
      categoryId: 'cat-food',
      date: '2026-12-22T09:30:00',
    });
    expect(entries[1]).toMatchObject({
      kind: 'expense',
      title: 'Cà phê',
      amount: 35000,
      categoryId: 'cat-food',
      date: '2026-12-22T09:30:00',
    });
    expect(entries[2]).toMatchObject({
      kind: 'expense',
      title: 'Đổ xăng',
      amount: 70000,
      categoryId: 'cat-transport',
      date: '2026-12-22T09:30:00',
    });
  });

  it('does NOT split "với" when the left side has no amount ("Ăn phở với bạn 45k")', () => {
    const entries = parse('Ăn phở với bạn 45k');
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({kind: 'expense', title: 'Ăn phở với bạn', amount: 45000});
  });

  it('detects Vietnamese income phrases alongside expenses', () => {
    const entries = parse('Nhận lương 15 triệu, đóng tiền điện 500k');
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({kind: 'income', title: 'Nhận lương', amount: 15000000});
    expect(entries[1]).toMatchObject({
      kind: 'expense',
      title: 'Đóng tiền điện',
      amount: 500000,
      categoryId: 'cat-bills',
    });
  });

  it('handles bonus and client payment as income', () => {
    expect(parse('Thưởng 2 củ')[0]).toMatchObject({kind: 'income', amount: 2000000});
    expect(parse('Khách trả 500k')[0]).toMatchObject({kind: 'income', amount: 500000});
  });

  describe('homograph traps and expense guards (never misclassified as debt or income)', () => {
    it.each([
      ['đi chợ 150k', 150000],
      ['di cho 150k', 150000],
      ['mua váy 400k', 400000],
      ['mua vay 400k', 400000],
      ['trà sữa 55k', 55000],
      ['tra sua 55k', 55000],
      ['ăn no 100k', 100000],
      ['an no 100k', 100000],
      ['mua sách một trăm nghìn', 100000],
      ['trả tiền điện 500k', 500000],
      ['trả góp 2 củ rưỡi', 2500000],
      ['mua quà cho mẹ 300k', 300000],
      ['gửi tiền cho mẹ 2tr', 2000000],
      ['đóng tiền học cho con 2tr', 2000000],
      ['cho bạn 100k', 100000],
      ['cho mẹ 500k', 500000],
      ['cho Nam một triệu', 1000000],
      ['đi hẹn hò 500k', 500000],
      ['mua hoa hồng 200k', 200000],
    ])('classifies "%s" as expense (%d)', (input, expectedAmount) => {
      const entries = parse(input);
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({kind: 'expense', amount: expectedAmount});
      expect(entries[0]?.reminderDate).toBeUndefined();
      expect(entries[0]?.hasReminderCue).toBeUndefined();
    });

    it('keeps "Nam" intact in title for "cho Nam một triệu"', () => {
      const entries = parse('cho Nam một triệu');
      expect(entries[0]).toMatchObject({kind: 'expense', title: 'Cho Nam', amount: 1000000});
    });
  });

  describe('income ("tiền ai cho" & expanded keywords)', () => {
    it.each([
      ['mẹ cho 500k', 500000, 'Mẹ', 'Mẹ cho'],
      ['me cho 500k', 500000, 'Me', 'Me cho'],
      ['anh Hùng cho 200k', 200000, 'Anh Hùng', 'Anh Hùng cho'],
      ['cô Hoa tặng 300k', 300000, 'Cô Hoa', 'Cô Hoa tặng'],
      ['bà ngoại lì xì 500k', 500000, 'Bà Ngoại', 'Bà ngoại lì xì'],
      ['Hùng cho 200k', 200000, 'Hùng', 'Hùng cho'],
      ['được mẹ cho 1 triệu', 1000000, 'Mẹ', 'Được mẹ cho'],
      ['sếp Tuấn thưởng 2 triệu', 2000000, 'Sếp Tuấn', 'Sếp Tuấn thưởng'],
    ])('classifies "%s" as income from %s', (input, expectedAmount, expectedPerson, expectedTitle) => {
      const entries = parse(input);
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({
        kind: 'income',
        amount: expectedAmount,
        personName: expectedPerson,
        title: expectedTitle,
      });
      expect(entries[0]?.categoryId).toBeUndefined();
    });

    it('detects expanded income keywords and caps income note at 50 chars', () => {
      expect(parse('Bán đồ cũ trên mạng 350k')[0]).toMatchObject({kind: 'income', amount: 350000});
      expect(parse('Hoàn tiền shopee 120k')[0]).toMatchObject({kind: 'income', amount: 120000});
      expect(parse('Học bổng kỳ này 5 triệu')[0]).toMatchObject({kind: 'income', amount: 5000000});

      const longIncome = parse('Nhận thưởng dự án cuối năm rất dài từ công ty phát triển phần mềm 10 triệu')[0];
      expect(longIncome?.kind).toBe('income');
      expect((longIncome?.title ?? '').length).toBeLessThanOrEqual(50);
    });
  });

  describe('balance_set intent (reconciling Cash / Bank / Total balance)', () => {
    it('classifies generic balance phrases as balance_set without walletHint', () => {
      expect(parse('Tiền đang có 28.866.000 đ')[0]).toMatchObject({
        kind: 'balance_set',
        title: 'Tiền đang có',
        amount: 28866000,
      });
      expect(parse('Tiền đang có 28.866.000 đ')[0]?.walletHint).toBeUndefined();
      expect(parse('so du hien co 5tr')[0]).toMatchObject({
        kind: 'balance_set',
        title: 'So du hien co',
        amount: 5000000,
      });
      expect(parse('đang có 3 triệu')[0]).toMatchObject({kind: 'balance_set', amount: 3000000});
      expect(parse('hiện có 1tr5')[0]).toMatchObject({kind: 'balance_set', amount: 1500000});
      expect(parse('số dư 10 triệu')[0]).toMatchObject({kind: 'balance_set', amount: 10000000});
    });

    it.each([
      ['tiền mặt đang có 2 triệu', 'cash', 2000000],
      ['tien mat con 1tr5', 'cash', 1500000],
      ['trong ví còn 1 triệu', 'cash', 1000000],
      ['ví còn 500k', 'cash', 500000],
      ['tài khoản đang có 15 triệu', 'bank', 15000000],
      ['tài khoản có 15 triệu', 'bank', 15000000],
      ['tai khoan con 5tr', 'bank', 5000000],
      ['số dư ngân hàng 12 triệu', 'bank', 12000000],
    ])('classifies "%s" as balance_set (%s, %d)', (input, expectedWallet, expectedAmount) => {
      const entries = parse(input);
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({
        kind: 'balance_set',
        walletHint: expectedWallet,
        amount: expectedAmount,
      });
      expect(entries[0]?.categoryId).toBeUndefined();
    });

    it('preserves leading-expense-verb guard so expense phrases stay expense', () => {
      expect(parse('ăn phở đang có khuyến mãi 50k')[0]).toMatchObject({kind: 'expense', amount: 50000});
      expect(parse('mua đồ đang có giảm giá 200k')[0]).toMatchObject({kind: 'expense', amount: 200000});
      expect(parse('đóng phí hiện có 100k')[0]).toMatchObject({kind: 'expense', amount: 100000});
      expect(parse('trả số dư thẻ 2tr')[0]).toMatchObject({kind: 'expense', amount: 2000000});
    });
  });

  describe('transfer intent (bank_to_cash & cash_to_bank)', () => {
    it.each([
      ['rút tiền mặt 2 triệu', 'bank_to_cash', 'Rút tiền mặt', 2000000],
      ['rut tien mat 1tr', 'bank_to_cash', 'Rút tiền mặt', 1000000],
      ['rút atm 500k', 'bank_to_cash', 'Rút tiền mặt', 500000],
      ['rút tiền atm 3 triệu', 'bank_to_cash', 'Rút tiền mặt', 3000000],
      ['rút từ tài khoản 2tr', 'bank_to_cash', 'Rút tiền mặt', 2000000],
      ['chuyển sang tiền mặt 1 triệu', 'bank_to_cash', 'Rút tiền mặt', 1000000],
      ['rút tiền ngân hàng 4 triệu', 'bank_to_cash', 'Rút tiền mặt', 4000000],
      ['rút tiền 2 triệu', 'bank_to_cash', 'Rút tiền mặt', 2000000],
      ['nạp vào tài khoản 3 triệu', 'cash_to_bank', 'Nạp vào tài khoản', 3000000],
      ['nap vao tai khoan 2tr', 'cash_to_bank', 'Nạp vào tài khoản', 2000000],
      ['nạp tài khoản 1 triệu', 'cash_to_bank', 'Nạp vào tài khoản', 1000000],
      ['gửi ngân hàng 5 triệu', 'cash_to_bank', 'Nạp vào tài khoản', 5000000],
      ['gui ngan hang 2tr', 'cash_to_bank', 'Nạp vào tài khoản', 2000000],
      ['gửi vào tài khoản 1tr5', 'cash_to_bank', 'Nạp vào tài khoản', 1500000],
      ['chuyển sang tài khoản 2 triệu', 'cash_to_bank', 'Nạp vào tài khoản', 2000000],
      ['nạp tiền mặt vào tài khoản 3 triệu', 'cash_to_bank', 'Nạp vào tài khoản', 3000000],
      ['nạp tiền vào ngân hàng 4 triệu', 'cash_to_bank', 'Nạp vào tài khoản', 4000000],
    ])('classifies "%s" as transfer (%s, %d)', (input, expectedDir, expectedTitle, expectedAmount) => {
      const entries = parse(input);
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({
        kind: 'transfer',
        transferDirection: expectedDir,
        title: expectedTitle,
        amount: expectedAmount,
      });
      expect(entries[0]?.walletHint).toBeUndefined();
      expect(entries[0]?.categoryId).toBeUndefined();
    });

    it('does not misclassify expense with "rút tiền" purpose or bare "rút tiền" without amount as transfer', () => {
      expect(parse('rút tiền mua cà phê 50k')[0]).toMatchObject({kind: 'expense', amount: 50000});
      expect(parse('rút tiền')[0]).toMatchObject({kind: 'expense', amount: null});
      expect(parse('nạp thẻ điện thoại 100k')[0]).toMatchObject({kind: 'expense', amount: 100000});
    });
  });

  describe('walletHint extraction across intents', () => {
    it('extracts cash/bank wallet hints and strips cue cleanly from titles', () => {
      expect(parse('Ăn phở 45k chuyển khoản')[0]).toMatchObject({
        kind: 'expense',
        title: 'Ăn phở',
        amount: 45000,
        categoryId: 'cat-food',
        walletHint: 'bank',
      });
      expect(parse('Mua áo 300k quét qr')[0]).toMatchObject({
        kind: 'expense',
        title: 'Mua áo',
        amount: 300000,
        walletHint: 'bank',
      });
      expect(parse('Đổ xăng 70k bằng tiền mặt')[0]).toMatchObject({
        kind: 'expense',
        title: 'Đổ xăng',
        amount: 70000,
        categoryId: 'cat-transport',
        walletHint: 'cash',
      });
      expect(parse('Cà phê 35k ck')[0]).toMatchObject({
        kind: 'expense',
        title: 'Cà phê',
        amount: 35000,
        walletHint: 'bank',
      });
      expect(parse('Mua trà sữa 50k momo')[0]).toMatchObject({
        kind: 'expense',
        title: 'Mua trà sữa',
        amount: 50000,
        walletHint: 'bank',
      });
      expect(parse('an pho 45k bang tien mat')[0]).toMatchObject({
        kind: 'expense',
        title: 'An pho',
        amount: 45000,
        walletHint: 'cash',
      });
    });

    it('keeps non-empty title when wallet cue IS the title and respects word boundaries for "ck"', () => {
      expect(parse('Quẹt thẻ 300k')[0]).toMatchObject({
        kind: 'expense',
        title: 'Quẹt thẻ',
        amount: 300000,
        walletHint: 'bank',
      });
      expect(parse('Nhận chuyển khoản 500k')[0]).toMatchObject({
        kind: 'income',
        title: 'Nhận chuyển khoản',
        amount: 500000,
        walletHint: 'bank',
      });
      expect(parse('Nhận lương 15 triệu chuyển khoản')[0]).toMatchObject({
        kind: 'income',
        title: 'Nhận lương',
        amount: 15000000,
        walletHint: 'bank',
      });
      expect(parse('Cho Nam vay 500k tiền mặt')[0]).toMatchObject({
        kind: 'debt_lend',
        title: 'Cho Nam vay',
        personName: 'Nam',
        amount: 500000,
        walletHint: 'cash',
      });
      // "check" / "cashback" must NOT match "ck"
      expect(parse('Mua snack 20k')[0]?.walletHint).toBeUndefined();
      expect(parse('Cashback 50k')[0]?.walletHint).toBeUndefined();
    });

    it('parses mixed balance_set, transfer, and expense clauses in a single utterance', () => {
      const mixed1 = parse('tiền mặt đang có 2 triệu, tài khoản có 15 triệu, ăn phở 50k');
      expect(mixed1).toHaveLength(3);
      expect(mixed1[0]).toMatchObject({kind: 'balance_set', walletHint: 'cash', amount: 2000000});
      expect(mixed1[1]).toMatchObject({kind: 'balance_set', walletHint: 'bank', amount: 15000000});
      expect(mixed1[2]).toMatchObject({kind: 'expense', title: 'Ăn phở', amount: 50000, categoryId: 'cat-food'});

      const mixed2 = parse('rút tiền mặt 2 triệu, đổ xăng 70k tiền mặt, mua áo 300k quét qr');
      expect(mixed2).toHaveLength(3);
      expect(mixed2[0]).toMatchObject({
        kind: 'transfer',
        transferDirection: 'bank_to_cash',
        title: 'Rút tiền mặt',
        amount: 2000000,
      });
      expect(mixed2[1]).toMatchObject({kind: 'expense', title: 'Đổ xăng', amount: 70000, walletHint: 'cash'});
      expect(mixed2[2]).toMatchObject({kind: 'expense', title: 'Mua áo', amount: 300000, walletHint: 'bank'});
    });
  });

  describe('debt lending (debt_lend)', () => {
    it.each([
      ['cho Nam vay 500k', 500000, 'Nam'],
      ['cho Nam vay một triệu', 1000000, 'Nam'],
      ['cho anh Hùng mượn 1tr', 1000000, 'Anh Hùng'],
      ['cho vay Nam 500k', 500000, 'Nam'],
      ['ứng tiền cho Lan 200k', 200000, 'Lan'],
      ['Nam vay 500k', 500000, 'Nam'],
      ['Huy nợ mình 1tr', 1000000, 'Huy'],
      ['em Minh mượn 500k', 500000, 'Em Minh'],
      ['Cho Mai vay 500k', 500000, 'Mai'],
      ['An vay 500k', 500000, 'An'],
      ['cho anh An vay 500k', 500000, 'Anh An'],
      ['Đạt vay 500k', 500000, 'Đạt'],
    ])('classifies "%s" as debt_lend (%d, %s)', (input, expectedAmount, expectedPerson) => {
      const entries = parse(input);
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({
        kind: 'debt_lend',
        amount: expectedAmount,
        personName: expectedPerson,
      });
      expect(entries[0]?.categoryId).toBeUndefined();
      expect((entries[0]?.title ?? '').length).toBeLessThanOrEqual(25);
    });

    it('parses collect-reminder debt_lend utterances ("nhắc đòi nợ Huy 1 triệu cuối tháng")', () => {
      const entries = parse('Nhắc đòi nợ Huy 1 triệu cuối tháng');
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({
        kind: 'debt_lend',
        title: 'Đòi nợ Huy',
        personName: 'Huy',
        amount: 1000000,
        reminderDate: '2026-12-31',
        reminderAtMillis: new Date(2026, 11, 31, 9, 0, 0).getTime(),
        reminderDirection: 'collect',
        hasReminderCue: true,
      });
    });
  });

  describe('debt borrowing (debt_borrow)', () => {
    it.each([
      ['mượn Lan 1 triệu', 1000000, 'Lan'],
      ['em mượn Lan 500k', 500000, 'Lan'],
      ['vay của chú Tư 2tr', 2000000, 'Chú Tư'],
      ['nợ Dũng 500k', 500000, 'Dũng'],
      ['mượn Nam hai trăm nghìn', 200000, 'Nam'],
    ])('classifies "%s" as debt_borrow (%d, %s)', (input, expectedAmount, expectedPerson) => {
      const entries = parse(input);
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({
        kind: 'debt_borrow',
        amount: expectedAmount,
        personName: expectedPerson,
      });
      expect((entries[0]?.title ?? '').length).toBeLessThanOrEqual(25);
    });

    it('treats future-scheduled repayment as debt_borrow with pay reminder', () => {
      const withCue = parse('Nhắc trả nợ Dũng 500k ngày mai lúc 8h tối');
      expect(withCue).toHaveLength(1);
      expect(withCue[0]).toMatchObject({
        kind: 'debt_borrow',
        title: 'Trả nợ Dũng',
        personName: 'Dũng',
        amount: 500000,
        reminderDate: '2026-12-23',
        reminderAtMillis: new Date(2026, 11, 23, 20, 0, 0).getTime(),
        reminderDirection: 'pay',
        hasReminderCue: true,
      });

      const futureOnly = parse('Trả nợ Dũng 500k ngày mai');
      expect(futureOnly).toHaveLength(1);
      expect(futureOnly[0]).toMatchObject({
        kind: 'debt_borrow',
        personName: 'Dũng',
        amount: 500000,
        reminderDate: '2026-12-23',
        reminderAtMillis: new Date(2026, 11, 23, 9, 0, 0).getTime(),
        reminderDirection: 'pay',
      });
    });
  });

  describe('debt settlements (debt_collect & debt_repay)', () => {
    it.each([
      ['Nam trả nợ 500k', 'debt_collect', 500000, 'Nam'],
      ['anh Huy mới trả nợ 1tr', 'debt_collect', 1000000, 'Anh Huy'],
      ['thu nợ Huy 1 triệu', 'debt_collect', 1000000, 'Huy'],
      ['Nam trả lại tiền cho mình 500k', 'debt_collect', 500000, 'Nam'],
      ['trả nợ Lan 1 triệu', 'debt_repay', 1000000, 'Lan'],
      ['trả nợ cho Dũng 500k', 'debt_repay', 500000, 'Dũng'],
      ['trả lại tiền cho Lan 500k', 'debt_repay', 500000, 'Lan'],
    ])('classifies "%s" as %s (%d, %s)', (input, expectedKind, expectedAmount, expectedPerson) => {
      const entries = parse(input);
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({
        kind: expectedKind,
        amount: expectedAmount,
        personName: expectedPerson,
      });
      expect(entries[0]?.reminderDate).toBeUndefined();
      expect((entries[0]?.title ?? '').length).toBeLessThanOrEqual(25);
    });
  });

  describe('comma-reminder clause merge & length caps', () => {
    it('merges comma-separated reminder tail into a single debt entry', () => {
      const entries = parse('Cho Nam vay 500k, nhắc đòi nợ cuối tháng');
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({
        kind: 'debt_lend',
        title: 'Cho Nam vay',
        personName: 'Nam',
        amount: 500000,
        reminderDate: '2026-12-31',
        reminderAtMillis: new Date(2026, 11, 31, 9, 0, 0).getTime(),
        reminderDirection: 'collect',
        hasReminderCue: true,
      });
    });

    it('merges reminder tails containing weekday numbers without misreading them as amounts', () => {
      const entries = parse('Cho Nam vay 500k, nhắc đòi nợ thứ 6');
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({
        kind: 'debt_lend',
        personName: 'Nam',
        amount: 500000,
        reminderDate: '2026-12-25',
        reminderDirection: 'collect',
        hasReminderCue: true,
      });
    });

    it('preserves separate past transaction date and future reminder date on the same entry', () => {
      const entries = parse('Hôm qua cho Nam vay 500k, nhắc đòi nợ cuối tháng');
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({
        kind: 'debt_lend',
        personName: 'Nam',
        amount: 500000,
        date: '2026-12-21T12:00:00',
        reminderDate: '2026-12-31',
        reminderDirection: 'collect',
        hasReminderCue: true,
      });
    });

    it('caps debt descriptions at 25 characters', () => {
      const entries = parse('Cho anh Nguyễn Hoàng Minh vay tiền đóng học phí đại học 2 triệu');
      expect(entries[0]?.kind).toBe('debt_lend');
      expect((entries[0]?.title ?? '').length).toBeLessThanOrEqual(25);
    });
  });

  describe('multi-entry mixed utterances', () => {
    it('splits mixed income, expense, debt+reminder, and repayment in one utterance', () => {
      const entries = parse(
        'Sáng nay mẹ cho 500k, ăn phở 45k, cho Nam vay 200k, nhắc đòi nợ cuối tuần và trả nợ Lan 1 triệu',
      );
      expect(entries).toHaveLength(4);
      expect(entries[0]).toMatchObject({
        kind: 'income',
        personName: 'Mẹ',
        amount: 500000,
        date: '2026-12-22T09:30:00',
      });
      expect(entries[1]).toMatchObject({
        kind: 'expense',
        title: 'Ăn phở',
        amount: 45000,
        categoryId: 'cat-food',
        date: '2026-12-22T09:30:00',
      });
      expect(entries[2]).toMatchObject({
        kind: 'debt_lend',
        personName: 'Nam',
        amount: 200000,
        reminderDate: '2026-12-26',
        reminderDirection: 'collect',
        hasReminderCue: true,
        date: '2026-12-22T09:30:00',
      });
      expect(entries[3]).toMatchObject({
        kind: 'debt_repay',
        personName: 'Lan',
        amount: 1000000,
        date: '2026-12-22T09:30:00',
      });
    });

    it('keeps two entries separate when the second reminder clause carries its own amount', () => {
      const entries = parse('Cho Nam vay 500k, nhắc trả nợ Dũng 300k ngày mai');
      expect(entries).toHaveLength(2);
      expect(entries[0]).toMatchObject({kind: 'debt_lend', personName: 'Nam', amount: 500000});
      expect(entries[1]).toMatchObject({
        kind: 'debt_borrow',
        personName: 'Dũng',
        amount: 300000,
        reminderDate: '2026-12-23',
        reminderDirection: 'pay',
        hasReminderCue: true,
      });
    });
  });

  describe('edge cases: empty inputs, person guards, unaccented variants, and reminder directions', () => {
    it('returns empty array for blank or punctuation-only transcripts', () => {
      expect(parse('   ')).toEqual([]);
      expect(parse(',,,')).toEqual([]);
    });

    it('merges pure future-date comma tails without cue and splits non-reminder comma clauses', () => {
      const mergedDate = parse('Cho Nam vay 500k, ngày mai');
      expect(mergedDate).toHaveLength(1);
      expect(mergedDate[0]).toMatchObject({
        kind: 'debt_lend',
        personName: 'Nam',
        amount: 500000,
        reminderDate: '2026-12-23',
        reminderDirection: 'collect',
      });

      const separate = parse('Ăn phở 45k, ngon quá');
      expect(separate).toHaveLength(2);

      const connectorWithDate = parse('Hôm qua ăn phở 45k và đổ xăng 50k');
      expect(connectorWithDate).toHaveLength(2);
      expect(connectorWithDate[0]?.date).toBe('2026-12-21T12:00:00');
      expect(connectorWithDate[1]?.date).toBe('2026-12-21T12:00:00');
    });

    it('handles extractPersonName and third-party subject boundary conditions', () => {
      expect(parse('Cho vay 500k')[0]).toMatchObject({kind: 'debt_lend', amount: 500000});
      expect(parse('Cho vay 500k')[0]?.personName).toBeUndefined();
      expect(parse('Đi vay 500k')[0]).toMatchObject({kind: 'debt_borrow', amount: 500000});
      expect(parse('Nợ 500k')[0]).toMatchObject({kind: 'debt_borrow', amount: 500000});
      expect(parse('Vay của bên Lan 500k')[0]).toMatchObject({kind: 'debt_borrow', personName: 'Lan', amount: 500000});
      expect(parse('Cho vay - 500k')[0]).toMatchObject({kind: 'debt_lend', amount: 500000});
      expect(parse('Cho vay 2 lần 500k')[0]).toMatchObject({kind: 'debt_lend', amount: 500000});
      expect(parse('cho vay tu 500k')[0]?.personName).toBeUndefined();
      expect(parse('cho vay An 500k')[0]).toMatchObject({kind: 'debt_lend', personName: 'An', amount: 500000});
      expect(parse('cho vay an 500k')[0]).toMatchObject({kind: 'debt_lend', personName: 'An', amount: 500000});
      expect(parse('cho anh an vay 500k')[0]).toMatchObject({kind: 'debt_lend', personName: 'Anh An', amount: 500000});
      expect(parse('Mượn Lan để mua xe 500k')[0]).toMatchObject({
        kind: 'debt_borrow',
        personName: 'Lan',
        amount: 500000,
      });
      expect(parse('Cho vay mua 500k')[0]?.personName).toBeUndefined();
      expect(parse('Đòi nợ Huy mình 500k')[0]).toMatchObject({kind: 'debt_lend', personName: 'Huy', amount: 500000});
      expect(parse('Cho tôi vay 500k')[0]?.personName).toBeUndefined();
      expect(parse('Ứng tiền xăng 200k')[0]).toMatchObject({kind: 'expense', amount: 200000});
      expect(parse('Trả lại tiền điện 500k')[0]).toMatchObject({kind: 'expense', amount: 500000});

      // Third-party subject rejections: punctuation, > 4 words, expense noun.
      expect(parse('... vay 500k')[0]).toMatchObject({kind: 'debt_borrow', amount: 500000});
      expect(parse('hôm nọ đi chơi với bạn vay 500k')[0]).toMatchObject({kind: 'expense', amount: 500000});
      expect(parse('tiền vay 500k')[0]).toMatchObject({kind: 'expense', amount: 500000});
    });

    it('guards income keywords and giver-recipient directions accurately', () => {
      expect(parse('nhan luong 15tr')[0]).toMatchObject({kind: 'income', amount: 15000000});
      expect(parse('tiền mừng cưới 500k')[0]).toMatchObject({kind: 'expense', amount: 500000});
      expect(parse('lì xì cho bạn 200k')[0]).toMatchObject({kind: 'expense', amount: 200000});
      expect(parse('mừng tuổi cho bé 200k')[0]).toMatchObject({kind: 'expense', amount: 200000});
      expect(parse('mua đồ đang có giảm giá 200k')[0]).toMatchObject({kind: 'expense', amount: 200000});
      expect(parse('đóng phí hiện có 100k')[0]).toMatchObject({kind: 'expense', amount: 100000});
      expect(parse('trả số dư thẻ 2tr')[0]).toMatchObject({kind: 'expense', amount: 2000000});

      expect(parse('công ty trách nhiệm hữu hạn ABC cho 500k')[0]).toMatchObject({kind: 'expense', amount: 500000});
      expect(parse('mình cho Lan 500k')[0]).toMatchObject({kind: 'expense', amount: 500000});
      expect(parse('em cho bạn 100k')[0]).toMatchObject({kind: 'expense', amount: 100000});
      expect(parse('anh cho em 200k')[0]).toMatchObject({kind: 'income', personName: 'Anh', amount: 200000});
      expect(parse('Nam chuyển cho Lan 500k')[0]).toMatchObject({kind: 'expense', amount: 500000});
      expect(parse('Nam chuyển cho mình 500k')[0]).toMatchObject({kind: 'income', personName: 'Nam', amount: 500000});
      expect(parse('Hùng gửi cho em 500k')[0]).toMatchObject({kind: 'income', personName: 'Hùng', amount: 500000});
      expect(parse('Mẹ gửi cho con 500k')[0]).toMatchObject({kind: 'income', personName: 'Mẹ', amount: 500000});
      expect(parse('Bà gửi cho cháu 500k')[0]).toMatchObject({kind: 'income', personName: 'Bà', amount: 500000});
    });

    it('covers Priority 3 guards, trailing debt fillers, unaccented intents, and reminder directions', () => {
      // Expense with future date skips Priority 3 cleanly.
      expect(parse('Ăn phở 45k ngày mai')[0]).toMatchObject({kind: 'expense', amount: 45000});
      // Self repaying falls through personRepaidDebtMatch to repayPhraseMatch.
      expect(parse('mình trả nợ 500k')[0]).toMatchObject({kind: 'debt_repay', amount: 500000});
      // Non-person and self subjects rejected on personReturnedRe.
      expect(parse('khách trả lại tiền 500k')[0]).toMatchObject({kind: 'income', amount: 500000});
      expect(parse('tôi trả lại tiền cho mình 500k')[0]).toMatchObject({kind: 'expense', amount: 500000});

      // Trailing debt filler stripped cleanly.
      expect(parse('Cho Nam vay hết 500k')[0]).toMatchObject({
        kind: 'debt_lend',
        title: 'Cho Nam vay',
        personName: 'Nam',
        amount: 500000,
      });

      // Reminder direction resolution across pay tail, default lend/borrow, and neutral tail.
      expect(parse('Mượn Lan 500k, nhắc trả nợ cuối tháng')[0]).toMatchObject({
        kind: 'debt_borrow',
        personName: 'Lan',
        reminderDirection: 'pay',
        reminderDate: '2026-12-31',
      });
      expect(parse('Cho Nam vay 500k cuối tháng')[0]).toMatchObject({
        kind: 'debt_lend',
        personName: 'Nam',
        reminderDirection: 'collect',
        reminderDate: '2026-12-31',
      });
      expect(parse('Mượn Lan 500k cuối tháng')[0]).toMatchObject({
        kind: 'debt_borrow',
        personName: 'Lan',
        reminderDirection: 'pay',
        reminderDate: '2026-12-31',
      });
      expect(parse('Cho Nam vay 500k, nhắc lại cuối tháng')[0]).toMatchObject({
        kind: 'debt_lend',
        personName: 'Nam',
        reminderDirection: 'collect',
        reminderDate: '2026-12-31',
      });

      // Debt entry without amount keeps amount: null and empty amountText.
      expect(parse('Nhắc đòi nợ Huy cuối tháng')[0]).toMatchObject({
        kind: 'debt_lend',
        personName: 'Huy',
        amount: null,
        amountText: '',
        reminderDate: '2026-12-31',
        reminderDirection: 'collect',
      });

      // Unaccented intents and "nghe nhac" non-reminder guard.
      expect(parse('nghe nhac 50k')[0]).toMatchObject({kind: 'expense', amount: 50000});
      expect(parse('nghe nhac 50k')[0]?.hasReminderCue).toBeUndefined();
      expect(parse('cho Nam vay 500k')[0]).toMatchObject({kind: 'debt_lend', personName: 'Nam', amount: 500000});
      expect(parse('ung truoc cho Lan 200k')[0]).toMatchObject({kind: 'debt_lend', personName: 'Lan', amount: 200000});
      expect(parse('nhac doi no Huy 1tr cuoi thang')[0]).toMatchObject({
        kind: 'debt_lend',
        personName: 'Huy',
        reminderDirection: 'collect',
      });
      expect(parse('nhac tra no Dung 500k ngay mai')[0]).toMatchObject({
        kind: 'debt_borrow',
        personName: 'Dung',
        reminderDirection: 'pay',
      });
      expect(parse('tra no Dung 500k ngay mai')[0]).toMatchObject({
        kind: 'debt_borrow',
        personName: 'Dung',
        reminderDirection: 'pay',
      });
      expect(parse('muon Lan 500k')[0]).toMatchObject({kind: 'debt_borrow', personName: 'Lan', amount: 500000});
      expect(parse('no Dung 500k')[0]).toMatchObject({kind: 'debt_borrow', personName: 'Dung', amount: 500000});
      expect(parse('Nam tra no 500k')[0]).toMatchObject({kind: 'debt_collect', personName: 'Nam', amount: 500000});
      expect(parse('thu no Huy 1tr')[0]).toMatchObject({kind: 'debt_collect', personName: 'Huy', amount: 1000000});
      expect(parse('Nam tra lai tien 500k')[0]).toMatchObject({
        kind: 'debt_collect',
        personName: 'Nam',
        amount: 500000,
      });
      expect(parse('tra lai cho Lan 500k')[0]).toMatchObject({
        kind: 'debt_repay',
        personName: 'Lan',
        amount: 500000,
      });
    });
  });
});
